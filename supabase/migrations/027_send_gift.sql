-- Migration 027: send_gift RPC
CREATE OR REPLACE FUNCTION public.send_gift(
  p_sender_id  UUID,
  p_creator_id UUID,
  p_session_id UUID,
  p_gift_id    UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_gift         RECORD;
  v_session_stat TEXT;
  v_creator_cut  INT;
  v_platform_cut INT;
  v_creator_usd  NUMERIC;
  v_rows         INT;
  v_tx_id        UUID;
BEGIN
  IF p_sender_id = p_creator_id THEN
    RETURN jsonb_build_object('status', 'SELF_GIFT');
  END IF;
  SELECT status INTO v_session_stat FROM public.live_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'SESSION_NOT_FOUND'); END IF;
  IF v_session_stat != 'live' THEN RETURN jsonb_build_object('status', 'SESSION_NOT_LIVE'); END IF;
  SELECT credits_cost, creator_credit_pct, is_active, name INTO v_gift
  FROM public.gift_catalog WHERE id = p_gift_id FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'GIFT_NOT_FOUND'); END IF;
  IF NOT v_gift.is_active THEN RETURN jsonb_build_object('status', 'GIFT_INACTIVE'); END IF;
  v_creator_cut  := FLOOR(v_gift.credits_cost * v_gift.creator_credit_pct / 100.0)::INT;
  v_platform_cut := v_gift.credits_cost - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  UPDATE public.wallets
  SET balance_credits = balance_credits - v_gift.credits_cost, updated_at = now()
  WHERE user_id = p_sender_id AND balance_credits >= v_gift.credits_cost;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE'); END IF;
  UPDATE public.wallets
  SET balance_payable_usd = balance_payable_usd + v_creator_usd, updated_at = now()
  WHERE user_id = p_creator_id;
  INSERT INTO public.gift_transactions
    (session_id, sender_id, creator_id, gift_id,
     credits_spent, creator_cut_credits, platform_cut_credits)
  VALUES
    (p_session_id, p_sender_id, p_creator_id, p_gift_id,
     v_gift.credits_cost, v_creator_cut, v_platform_cut)
  RETURNING id INTO v_tx_id;
  INSERT INTO public.private_room_access (session_id, user_id, credits_contributed)
  VALUES (p_session_id, p_sender_id, v_gift.credits_cost)
  ON CONFLICT (session_id, user_id) DO UPDATE
    SET credits_contributed = private_room_access.credits_contributed + EXCLUDED.credits_contributed;
  UPDATE public.live_sessions
  SET total_gifts_credits = total_gifts_credits + v_gift.credits_cost, updated_at = now()
  WHERE id = p_session_id;
  PERFORM public._ledger_write(p_sender_id,  'debit',  'credits',     v_gift.credits_cost, 'gift', v_tx_id, 'Gift: ' || v_gift.name);
  PERFORM public._ledger_write(p_creator_id, 'credit', 'payable_usd', v_creator_usd,       'gift', v_tx_id, 'Gift revenue: ' || v_gift.name);
  RETURN jsonb_build_object(
    'status',             'SUCCESS',
    'transactionId',      v_tx_id,
    'creditsSpent',       v_gift.credits_cost,
    'creatorCutCredits',  v_creator_cut,
    'platformCutCredits', v_platform_cut
  );
END;
$$;
