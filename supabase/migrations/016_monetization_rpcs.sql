-- Migration 016: Modify wallet RPCs to write ledger + new monetization RPCs
-- All financial operations are atomic (single DB transaction).
-- running_balance is captured via SELECT after UPDATE — accurate within same tx.

-- ─── Helper: _ledger_write ────────────────────────────────────────────────────
-- Internal function called by every RPC that moves wallet balance.
-- Not exposed as an RPC (no SECURITY DEFINER on its own caller interface).

CREATE OR REPLACE FUNCTION public._ledger_write(
  p_user_id   UUID,
  p_type      TEXT,   -- 'credit' | 'debit' | 'lock' | 'unlock'
  p_wallet    TEXT,   -- 'credits' | 'payable_usd'
  p_amount    NUMERIC,
  p_ref_type  TEXT DEFAULT NULL,
  p_ref_id    UUID DEFAULT NULL,
  p_desc      TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_running NUMERIC;
BEGIN
  IF p_wallet = 'credits' THEN
    SELECT balance_credits     INTO v_running FROM public.wallets WHERE user_id = p_user_id;
  ELSE
    SELECT balance_payable_usd INTO v_running FROM public.wallets WHERE user_id = p_user_id;
  END IF;
  INSERT INTO public.wallet_ledger
    (user_id, entry_type, wallet_type, amount, running_balance, ref_type, ref_id, description)
  VALUES
    (p_user_id, p_type, p_wallet, p_amount, COALESCE(v_running, 0), p_ref_type, p_ref_id, p_desc);
END;
$$;

-- ─── wallet_debit (replace — adds ledger write) ───────────────────────────────

CREATE OR REPLACE FUNCTION public.wallet_debit(
  p_user_id     UUID,
  p_amount      NUMERIC,
  p_type        TEXT,
  p_ref_type    TEXT DEFAULT NULL,
  p_ref_id      UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL
) RETURNS TABLE (success BOOLEAN, new_balance NUMERIC, error_msg TEXT)
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_current NUMERIC;
  v_new     NUMERIC;
BEGIN
  IF p_type = 'credits' THEN
    SELECT balance_credits     INTO v_current FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  ELSE
    SELECT balance_payable_usd INTO v_current FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  END IF;
  IF v_current IS NULL THEN
    RETURN QUERY SELECT false, 0::NUMERIC, 'Wallet not found';
    RETURN;
  END IF;
  IF v_current < p_amount THEN
    RETURN QUERY SELECT false, v_current, 'Insufficient balance';
    RETURN;
  END IF;
  v_new := v_current - p_amount;
  IF p_type = 'credits' THEN
    UPDATE public.wallets SET balance_credits     = v_new, updated_at = now() WHERE user_id = p_user_id;
  ELSE
    UPDATE public.wallets SET balance_payable_usd = v_new, updated_at = now() WHERE user_id = p_user_id;
  END IF;
  PERFORM public._ledger_write(p_user_id, 'debit', p_type, p_amount, p_ref_type, p_ref_id, p_description);
  RETURN QUERY SELECT true, v_new, NULL::TEXT;
END;
$$;

-- ─── wallet_credit (replace — adds ledger write) ──────────────────────────────

CREATE OR REPLACE FUNCTION public.wallet_credit(
  p_user_id     UUID,
  p_amount      NUMERIC,
  p_type        TEXT,
  p_ref_type    TEXT DEFAULT NULL,
  p_ref_id      UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL
) RETURNS NUMERIC
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_new NUMERIC;
BEGIN
  INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
  VALUES (
    p_user_id,
    CASE WHEN p_type = 'credits'     THEN p_amount ELSE 0 END,
    CASE WHEN p_type = 'payable_usd' THEN p_amount ELSE 0 END
  )
  ON CONFLICT (user_id) DO UPDATE SET
    balance_credits     = wallets.balance_credits     + CASE WHEN p_type = 'credits'     THEN p_amount ELSE 0 END,
    balance_payable_usd = wallets.balance_payable_usd + CASE WHEN p_type = 'payable_usd' THEN p_amount ELSE 0 END,
    updated_at          = now()
  RETURNING
    CASE WHEN p_type = 'credits' THEN balance_credits ELSE balance_payable_usd END
  INTO v_new;
  PERFORM public._ledger_write(p_user_id, 'credit', p_type, p_amount, p_ref_type, p_ref_id, p_description);
  RETURN v_new;
END;
$$;

-- ─── lock_for_payout ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.lock_for_payout(
  p_creator_id UUID,
  p_amount     NUMERIC,
  p_payout_id  UUID
) RETURNS TABLE (success BOOLEAN, error_msg TEXT)
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_balance NUMERIC;
BEGIN
  SELECT balance_payable_usd INTO v_balance
  FROM public.wallets WHERE user_id = p_creator_id FOR UPDATE;
  IF v_balance IS NULL THEN
    RETURN QUERY SELECT false, 'Wallet not found';
    RETURN;
  END IF;
  IF v_balance < p_amount THEN
    RETURN QUERY SELECT false, 'Insufficient balance';
    RETURN;
  END IF;
  UPDATE public.wallets
  SET balance_payable_usd = balance_payable_usd - p_amount,
      locked_balance      = locked_balance      + p_amount,
      updated_at          = now()
  WHERE user_id = p_creator_id;
  PERFORM public._ledger_write(p_creator_id, 'lock', 'payable_usd', p_amount, 'payout', p_payout_id, 'Payout lock');
  RETURN QUERY SELECT true, NULL::TEXT;
END;
$$;

-- ─── release_payout_lock ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.release_payout_lock(
  p_creator_id UUID,
  p_amount     NUMERIC,
  p_payout_id  UUID,
  p_success    BOOLEAN
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF p_success THEN
    UPDATE public.wallets
    SET locked_balance = locked_balance - p_amount, updated_at = now()
    WHERE user_id = p_creator_id;
    PERFORM public._ledger_write(p_creator_id, 'debit', 'payable_usd', p_amount, 'payout', p_payout_id, 'Payout completed');
  ELSE
    UPDATE public.wallets
    SET locked_balance      = locked_balance      - p_amount,
        balance_payable_usd = balance_payable_usd + p_amount,
        updated_at          = now()
    WHERE user_id = p_creator_id;
    PERFORM public._ledger_write(p_creator_id, 'unlock', 'payable_usd', p_amount, 'payout', p_payout_id, 'Payout failed');
  END IF;
END;
$$;

-- ─── subscribe_credits ────────────────────────────────────────────────────────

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
BEGIN
  IF p_subscriber_id = p_creator_id THEN
    RETURN jsonb_build_object('status', 'SELF_SUBSCRIBE');
  END IF;
  v_creator_cut  := FLOOR(p_price_credits::NUMERIC * (100 - p_platform_fee_pct) / 100)::INT;
  v_platform_cut := p_price_credits - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  v_next_renewal := now() + INTERVAL '30 days';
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
  IF NOT EXISTS (
    SELECT 1 FROM public.wallets
    WHERE user_id = p_subscriber_id AND balance_credits >= p_price_credits
  ) THEN
    RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE');
  END IF;
  UPDATE public.wallets
  SET balance_credits = balance_credits - p_price_credits, updated_at = now()
  WHERE user_id = p_subscriber_id;
  INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
  VALUES (p_creator_id, 0, v_creator_usd)
  ON CONFLICT (user_id) DO UPDATE
    SET balance_payable_usd = wallets.balance_payable_usd + v_creator_usd,
        updated_at          = now();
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
  PERFORM public._ledger_write(p_subscriber_id, 'debit',  'credits',     p_price_credits, 'subscription', v_sub_id, 'Subscription payment');
  PERFORM public._ledger_write(p_creator_id,    'credit', 'payable_usd', v_creator_usd,   'subscription', v_sub_id, 'Subscription revenue');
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

-- ─── renew_subscription ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.renew_subscription(
  p_subscription_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_sub           RECORD;
  v_creator_cut   INT;
  v_platform_cut  INT;
  v_creator_usd   NUMERIC;
  v_rows          INT;
BEGIN
  SELECT s.id, s.subscriber_id, s.creator_id, s.status,
         s.price_credits, s.platform_fee_pct, s.renewed_count,
         s.next_renewal, s.grace_period_ends_at
  INTO v_sub
  FROM public.subscriptions s
  WHERE s.id = p_subscription_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'NOT_FOUND');
  END IF;
  IF v_sub.status = 'past_due' AND v_sub.grace_period_ends_at IS NOT NULL
     AND v_sub.grace_period_ends_at <= now() THEN
    UPDATE public.subscriptions
    SET status = 'expired', updated_at = now()
    WHERE id = v_sub.id;
    INSERT INTO public.subscription_events
      (subscription_id, event_type, amount_credits, platform_cut, creator_cut, triggered_by)
    VALUES (v_sub.id, 'expired', 0, 0, 0, 'worker');
    RETURN jsonb_build_object('status', 'GRACE_EXPIRED');
  END IF;
  IF v_sub.status NOT IN ('active', 'past_due') THEN
    RETURN jsonb_build_object('status', 'NOT_RENEWABLE');
  END IF;
  IF v_sub.price_credits IS NULL OR v_sub.price_credits <= 0 THEN
    RETURN jsonb_build_object('status', 'INVALID_PRICE');
  END IF;
  v_creator_cut  := FLOOR(v_sub.price_credits::NUMERIC * (100 - v_sub.platform_fee_pct) / 100)::INT;
  v_platform_cut := v_sub.price_credits - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  UPDATE public.wallets
  SET balance_credits = balance_credits - v_sub.price_credits, updated_at = now()
  WHERE user_id = v_sub.subscriber_id
    AND balance_credits >= v_sub.price_credits;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    IF v_sub.status = 'active' THEN
      UPDATE public.subscriptions
      SET status               = 'past_due',
          grace_period_ends_at = now() + INTERVAL '3 days',
          updated_at           = now()
      WHERE id = v_sub.id;
    END IF;
    INSERT INTO public.subscription_events
      (subscription_id, event_type, amount_credits, platform_cut, creator_cut, triggered_by)
    VALUES (v_sub.id, 'renewal_failed', 0, 0, 0, 'worker');
    RETURN jsonb_build_object('status', 'RENEWAL_FAILED');
  END IF;
  UPDATE public.wallets
  SET balance_payable_usd = balance_payable_usd + v_creator_usd, updated_at = now()
  WHERE user_id = v_sub.creator_id;
  UPDATE public.subscriptions
  SET status               = 'active',
      next_renewal         = now() + INTERVAL '30 days',
      grace_period_ends_at = NULL,
      renewed_count        = v_sub.renewed_count + 1,
      updated_at           = now()
  WHERE id = v_sub.id;
  PERFORM public._ledger_write(v_sub.subscriber_id, 'debit',  'credits',     v_sub.price_credits, 'subscription', v_sub.id, 'Subscription renewal');
  PERFORM public._ledger_write(v_sub.creator_id,    'credit', 'payable_usd', v_creator_usd,       'subscription', v_sub.id, 'Subscription renewal revenue');
  INSERT INTO public.subscription_events
    (subscription_id, event_type, amount_credits, platform_cut, creator_cut, triggered_by)
  VALUES (v_sub.id, 'renewed', v_sub.price_credits, v_platform_cut, v_creator_cut, 'worker');
  RETURN jsonb_build_object('status', 'RENEWED');
END;
$$;

-- ─── purchase_ppv ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.purchase_ppv(
  p_buyer_id         UUID,
  p_content_type     TEXT,
  p_content_id       UUID,
  p_creator_id       UUID,
  p_price_credits    INT,
  p_platform_fee_pct NUMERIC
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_creator_cut  INT;
  v_platform_cut INT;
  v_creator_usd  NUMERIC;
  v_purchase_id  UUID;
  v_rows         INT;
BEGIN
  IF p_buyer_id = p_creator_id THEN
    RETURN 'SELF_PURCHASE';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ppv_purchases
    WHERE buyer_id = p_buyer_id AND content_type = p_content_type AND content_id = p_content_id
      AND (expires_at IS NULL OR expires_at > now())
  ) THEN
    RETURN 'ALREADY_PURCHASED';
  END IF;
  v_creator_cut  := FLOOR(p_price_credits::NUMERIC * (100 - p_platform_fee_pct) / 100)::INT;
  v_platform_cut := p_price_credits - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  UPDATE public.wallets
  SET balance_credits = balance_credits - p_price_credits, updated_at = now()
  WHERE user_id = p_buyer_id AND balance_credits >= p_price_credits;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN 'INSUFFICIENT_BALANCE';
  END IF;
  INSERT INTO public.ppv_purchases
    (buyer_id, content_type, content_id, creator_id,
     price_credits, platform_cut_credits, creator_cut_credits)
  VALUES
    (p_buyer_id, p_content_type, p_content_id, p_creator_id,
     p_price_credits, v_platform_cut, v_creator_cut)
  ON CONFLICT (buyer_id, content_type, content_id) DO NOTHING
  RETURNING id INTO v_purchase_id;
  IF v_purchase_id IS NULL THEN
    UPDATE public.wallets
    SET balance_credits = balance_credits + p_price_credits, updated_at = now()
    WHERE user_id = p_buyer_id;
    RETURN 'ALREADY_PURCHASED';
  END IF;
  INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
  VALUES (p_creator_id, 0, v_creator_usd)
  ON CONFLICT (user_id) DO UPDATE
    SET balance_payable_usd = wallets.balance_payable_usd + v_creator_usd,
        updated_at          = now();
  PERFORM public._ledger_write(p_buyer_id,   'debit',  'credits',     p_price_credits, 'ppv', v_purchase_id, 'PPV purchase');
  PERFORM public._ledger_write(p_creator_id, 'credit', 'payable_usd', v_creator_usd,   'ppv', v_purchase_id, 'PPV revenue');
  RETURN 'SUCCESS';
END;
$$;
