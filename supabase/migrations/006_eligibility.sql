-- 006_eligibility.sql
-- Creator eligibility flags, user freeze controls, atomic wallet RPCs, DB triggers

-- ─── Freeze columns on users ─────────────────────────────────────────────────

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_frozen           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS frozen_reason       TEXT,
  ADD COLUMN IF NOT EXISTS frozen_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS frozen_by           UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS transaction_limit_usd NUMERIC(14,4);

-- ─── Make admin_audit_logs actor nullable (system events have no admin_id) ───

ALTER TABLE public.admin_audit_logs
  ALTER COLUMN admin_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS actor_type TEXT DEFAULT 'admin'
    CHECK (actor_type IN ('admin', 'system', 'webhook', 'user'));

-- ─── Creator eligibility table ───────────────────────────────────────────────

CREATE TABLE public.creator_eligibility (
  user_id             UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  can_monetize        BOOLEAN NOT NULL DEFAULT false,
  can_stream          BOOLEAN NOT NULL DEFAULT true,
  can_adult_content   BOOLEAN NOT NULL DEFAULT false,
  can_payout          BOOLEAN NOT NULL DEFAULT false,
  blocked_reason      TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Atomic wallet debit (row-level lock, returns success + new_balance) ─────

CREATE OR REPLACE FUNCTION public.wallet_debit(
  p_user_id  UUID,
  p_amount   NUMERIC,
  p_type     TEXT   -- 'credits' | 'payable_usd'
) RETURNS TABLE (success BOOLEAN, new_balance NUMERIC, error_msg TEXT)
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_current  NUMERIC;
  v_new      NUMERIC;
BEGIN
  IF p_type = 'credits' THEN
    SELECT balance_credits      INTO v_current FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  ELSE
    SELECT balance_payable_usd  INTO v_current FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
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
    UPDATE public.wallets SET balance_credits      = v_new, updated_at = NOW() WHERE user_id = p_user_id;
  ELSE
    UPDATE public.wallets SET balance_payable_usd  = v_new, updated_at = NOW() WHERE user_id = p_user_id;
  END IF;

  RETURN QUERY SELECT true, v_new, NULL::TEXT;
END;
$$;

-- ─── Atomic wallet credit (upserts wallet row if missing) ────────────────────

CREATE OR REPLACE FUNCTION public.wallet_credit(
  p_user_id  UUID,
  p_amount   NUMERIC,
  p_type     TEXT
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
    updated_at          = NOW()
  RETURNING
    CASE WHEN p_type = 'credits' THEN balance_credits ELSE balance_payable_usd END
  INTO v_new;

  RETURN v_new;
END;
$$;

-- ─── Recalculate creator eligibility from current state ──────────────────────

CREATE OR REPLACE FUNCTION public.recalculate_creator_eligibility(p_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_kyc_status      TEXT;
  v_role            TEXT;
  v_adult_enabled   BOOLEAN;
  v_min_payout      NUMERIC := 20;
  v_payable_balance NUMERIC := 0;
BEGIN
  SELECT kyc_status, role INTO v_kyc_status, v_role
    FROM public.users WHERE id = p_user_id;

  SELECT adult_content_enabled INTO v_adult_enabled
    FROM public.creator_settings WHERE user_id = p_user_id;

  SELECT (value #>> '{}')::NUMERIC INTO v_min_payout
    FROM public.app_config WHERE key = 'platform.min_payout_usd';

  SELECT balance_payable_usd INTO v_payable_balance
    FROM public.wallets WHERE user_id = p_user_id;

  INSERT INTO public.creator_eligibility
    (user_id, can_monetize, can_stream, can_adult_content, can_payout, updated_at)
  VALUES (
    p_user_id,
    v_kyc_status = 'approved' AND v_role = 'creator',
    v_role IN ('creator', 'admin'),
    v_kyc_status = 'approved' AND COALESCE(v_adult_enabled, false),
    v_kyc_status = 'approved' AND COALESCE(v_payable_balance, 0) >= COALESCE(v_min_payout, 20),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_monetize      = EXCLUDED.can_monetize,
    can_stream        = EXCLUDED.can_stream,
    can_adult_content = EXCLUDED.can_adult_content,
    can_payout        = EXCLUDED.can_payout,
    updated_at        = NOW();
END;
$$;

-- ─── Trigger: recalculate on kyc_status change ───────────────────────────────

CREATE OR REPLACE FUNCTION public.trg_on_kyc_status_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    PERFORM public.recalculate_creator_eligibility(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_kyc_change ON public.users;
CREATE TRIGGER trg_users_kyc_change
  AFTER UPDATE OF kyc_status ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.trg_on_kyc_status_change();

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX idx_users_frozen     ON public.users(is_frozen) WHERE is_frozen = true;
CREATE INDEX idx_users_kyc_status ON public.users(kyc_status);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.creator_eligibility ENABLE ROW LEVEL SECURITY;
CREATE POLICY "eligibility_own_read" ON public.creator_eligibility
  FOR SELECT USING (user_id = auth.uid());
