-- 007_auth_profiles.sql
-- Unified operational state, idempotency keys, onboarding progress

-- ─── Operational State ───────────────────────────────────────────────────────
-- Single source of truth for what a user can do.
-- Computed automatically via trigger; admin can override with reason.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS operational_state TEXT NOT NULL DEFAULT 'active'
    CHECK (operational_state IN ('active', 'frozen', 'restricted', 'pending_kyc', 'suspended'));

-- Compute operational_state from constituent fields
CREATE OR REPLACE FUNCTION public.compute_operational_state(
  p_is_active  BOOLEAN,
  p_is_frozen  BOOLEAN,
  p_kyc_status TEXT,
  p_role       TEXT
) RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF NOT p_is_active                                    THEN RETURN 'suspended';  END IF;
  IF p_is_frozen                                        THEN RETURN 'frozen';     END IF;
  IF p_role = 'creator'
     AND p_kyc_status IN ('none', 'pending', 'processing', 'manual_review')
                                                        THEN RETURN 'pending_kyc'; END IF;
  RETURN 'active';
END;
$$;

-- Trigger: keep operational_state in sync automatically
CREATE OR REPLACE FUNCTION public.trg_sync_operational_state()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.operational_state := public.compute_operational_state(
    NEW.is_active, NEW.is_frozen, NEW.kyc_status, NEW.role
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_operational_state ON public.users;
CREATE TRIGGER trg_users_operational_state
  BEFORE INSERT OR UPDATE OF is_active, is_frozen, kyc_status, role
  ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_operational_state();

-- Backfill existing rows
UPDATE public.users SET operational_state = public.compute_operational_state(
  is_active, is_frozen, kyc_status, role
);

-- ─── Idempotency Keys ─────────────────────────────────────────────────────────

CREATE TABLE public.idempotency_keys (
  key           TEXT        NOT NULL,
  user_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint      TEXT        NOT NULL,
  response_code INT,
  response_body JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
  PRIMARY KEY (key, user_id)
);

CREATE INDEX idx_idempotency_expires ON public.idempotency_keys(expires_at);

-- ─── Onboarding Progress ──────────────────────────────────────────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_progress JSONB NOT NULL DEFAULT
    '{"profile_complete": false, "kyc_submitted": false, "kyc_approved": false, "payout_method_set": false}',
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ;

-- Mark profile_complete when display_name + username + bio are filled
CREATE OR REPLACE FUNCTION public.trg_check_profile_complete()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.display_name IS NOT NULL
     AND NEW.username   IS NOT NULL
     AND NEW.bio        IS NOT NULL
     AND NEW.avatar_url IS NOT NULL THEN
    NEW.onboarding_progress := jsonb_set(
      NEW.onboarding_progress, '{profile_complete}', 'true'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_onboarding ON public.profiles;
CREATE TRIGGER trg_profiles_onboarding
  BEFORE INSERT OR UPDATE OF display_name, username, bio, avatar_url
  ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_check_profile_complete();

-- Update onboarding_progress.kyc_approved when kyc_status changes
CREATE OR REPLACE FUNCTION public.trg_sync_kyc_onboarding()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    UPDATE public.profiles SET
      onboarding_progress = jsonb_set(
        jsonb_set(onboarding_progress,
          '{kyc_submitted}', (NEW.kyc_status != 'none')::TEXT::JSONB),
        '{kyc_approved}', (NEW.kyc_status = 'approved')::TEXT::JSONB
      )
    WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_kyc_onboarding ON public.users;
CREATE TRIGGER trg_users_kyc_onboarding
  AFTER UPDATE OF kyc_status ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_kyc_onboarding();

-- ─── RLS for idempotency_keys ─────────────────────────────────────────────────

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "idempotency_own" ON public.idempotency_keys
  FOR ALL USING (user_id = auth.uid());

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX idx_users_operational_state ON public.users(operational_state);
CREATE INDEX idx_profiles_username       ON public.profiles(username);
