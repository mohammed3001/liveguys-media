-- Migration 026: send_tip_atomic RPC
CREATE OR REPLACE FUNCTION public.send_tip_atomic(
  p_sender_id        UUID,
  p_creator_id       UUID,
  p_amount_credits   INT,
  p_platform_fee_pct NUMERIC,
  p_message          TEXT DEFAULT NULL,
  p_post_id          UUID DEFAULT NULL,
  p_session_id       UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_creator_cut  INT;
  v_platform_cut INT;
  v_creator_usd  NUMERIC;
  v_tip_id       UUID;
  v_rows         INT;
BEGIN
  IF p_sender_id = p_creator_id THEN
    RETURN jsonb_build_object('status', 'SELF_TIP');
  END IF;
  IF p_amount_credits <= 0 THEN
    RETURN jsonb_build_object('status', 'INVALID_AMOUNT');
  END IF;
  v_creator_cut  := FLOOR(p_amount_credits::NUMERIC * (100 - p_platform_fee_pct) / 100)::INT;
  v_platform_cut := p_amount_credits - v_creator_cut;
  v_creator_usd  := v_creator_cut::NUMERIC / 100.0;
  UPDATE public.wallets
  SET balance_credits = balance_credits - p_amount_credits, updated_at = now()
  WHERE user_id = p_sender_id AND balance_credits >= p_amount_credits;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE');
  END IF;
  INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
  VALUES (p_creator_id, 0, v_creator_usd)
  ON CONFLICT (user_id) DO UPDATE
    SET balance_payable_usd = wallets.balance_payable_usd + v_creator_usd,
        updated_at          = now();
  INSERT INTO public.tips
    (sender_id, creator_id, amount_credits, platform_cut_credits, creator_cut_credits,
     message, post_id, session_id)
  VALUES
    (p_sender_id, p_creator_id, p_amount_credits, v_platform_cut, v_creator_cut,
     p_message, p_post_id, p_session_id)
  RETURNING id INTO v_tip_id;
  PERFORM public._ledger_write(p_sender_id,  'debit',  'credits',     p_amount_credits, 'tip', v_tip_id, 'Tip sent');
  PERFORM public._ledger_write(p_creator_id, 'credit', 'payable_usd', v_creator_usd,   'tip', v_tip_id, 'Tip revenue');
  RETURN jsonb_build_object(
    'status',        'SUCCESS',
    'tipId',         v_tip_id,
    'amountCredits', p_amount_credits,
    'creatorCut',    v_creator_cut,
    'platformCut',   v_platform_cut
  );
END;
$$;
