-- Migration 017: Fix subscribe_credits TOCTOU race condition
--
-- The original subscribe_credits (016) used a two-step pattern:
--   1. SELECT EXISTS ... WHERE balance >= amount
--   2. UPDATE wallets SET balance -= amount
-- Between those two statements, a concurrent transaction could debit the wallet,
-- allowing the balance to go negative (overdraft).
--
-- All other financial RPCs (purchase_ppv, send_tip_atomic, renew_subscription,
-- send_gift) use the correct atomic pattern:
--   UPDATE wallets SET balance -= amount WHERE balance >= amount
--   GET DIAGNOSTICS rows = ROW_COUNT; IF rows = 0 → INSUFFICIENT_BALANCE
--
-- This migration replaces subscribe_credits with the correct atomic pattern.

CREATE OR REPLACE FUNCTION public.subscribe_credits(
  p_subscriber_id    UUID,
  p_creator_id       UUID,
  p_tier_id          UUID,
  p_price_credits    INT,
  p_platform_fee_pct NUMERIC
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_sub           RECORD;
  v_sub_id        UUID;
  v_creator_cut   INT;
  v_platform_cut  INT;
  v_creator_usd   NUMERIC;
  v_event_type    TEXT;
  v_next_renewal  TIMESTAMPTZ;
  v_rows          INT;
BEGIN
  IF p_subscriber_id = p_creator_id THEN
    RETURN jsonb_build_object('status', 'SELF_SUBSCRIBE');
  END IF;

  v_creator_cut  := FLOOR(p_price_credits::NUMERIC * (100 - p_platform_fee_pct) / 100)::INT;
  v_platform_cut := p_price_credits - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  v_next_renewal := now() + INTERVAL '30 days';

  -- Lock subscription row if exists
  SELECT id, status, next_renewal INTO v_sub
  FROM public.subscriptions
  WHERE subscriber_id = p_subscriber_id AND creator_id = p_creator_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_sub.status IN ('active', 'cancelled') AND v_sub.next_renewal > now() THEN
      RETURN jsonb_build_object('status', 'ALREADY_SUBSCRIBED');
    END IF;
    v_event_type := 'reactivated';
  ELSE
    v_event_type := 'created';
  END IF;

  -- Atomic debit: single statement, no TOCTOU window
  UPDATE public.wallets
  SET balance_credits = balance_credits - p_price_credits,
      updated_at      = now()
  WHERE user_id = p_subscriber_id
    AND balance_credits >= p_price_credits;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE');
  END IF;

  -- Credit creator
  INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
  VALUES (p_creator_id, 0, v_creator_usd)
  ON CONFLICT (user_id) DO UPDATE
    SET balance_payable_usd = wallets.balance_payable_usd + v_creator_usd,
        updated_at          = now();

  -- Upsert subscription row
  IF v_event_type = 'reactivated' THEN
    UPDATE public.subscriptions SET
      status               = 'active',
      tier_id              = p_tier_id,
      price_credits        = p_price_credits,
      platform_fee_pct     = p_platform_fee_pct,
      next_renewal         = v_next_renewal,
      grace_period_ends_at = NULL,
      cancelled_at         = NULL,
      renewed_count        = 0,
      updated_at           = now()
    WHERE id = v_sub.id
    RETURNING id INTO v_sub_id;
  ELSE
    INSERT INTO public.subscriptions
      (subscriber_id, creator_id, tier_id, price_credits, platform_fee_pct,
       status, next_renewal, price, currency, gateway_code)
    VALUES
      (p_subscriber_id, p_creator_id, p_tier_id, p_price_credits, p_platform_fee_pct,
       'active', v_next_renewal, p_price_credits::NUMERIC / 100.0, 'USD', 'credits')
    ON CONFLICT (subscriber_id, creator_id) DO UPDATE SET
      status           = 'active',
      tier_id          = p_tier_id,
      price_credits    = p_price_credits,
      next_renewal     = v_next_renewal,
      renewed_count    = 0,
      updated_at       = now()
    RETURNING id INTO v_sub_id;
    v_event_type := 'created';
  END IF;

  -- Ledger entries
  PERFORM public._ledger_write(p_subscriber_id, 'debit',  'credits',     p_price_credits, 'subscription', v_sub_id, 'Subscription payment');
  PERFORM public._ledger_write(p_creator_id,    'credit', 'payable_usd', v_creator_usd,   'subscription', v_sub_id, 'Subscription revenue');

  -- Event log
  INSERT INTO public.subscription_events
    (subscription_id, event_type, amount_credits, platform_cut, creator_cut, triggered_by)
  VALUES
    (v_sub_id, v_event_type, p_price_credits, v_platform_cut, v_creator_cut, 'user');

  RETURN jsonb_build_object(
    'status',         'SUCCESS',
    'subscriptionId', v_sub_id,
    'eventType',      v_event_type,
    'priceCredits',   p_price_credits,
    'creatorCut',     v_creator_cut,
    'platformCut',    v_platform_cut
  );
END;
$$;
