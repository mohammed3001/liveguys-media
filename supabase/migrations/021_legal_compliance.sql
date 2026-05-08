-- 021_legal_compliance.sql
-- Adds terms acceptance, user soft-delete, data purge tracking, and audit log retention.

-- ─── Users: legal & soft-delete columns ──────────────────────────────────────

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS terms_accepted_at       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terms_version           TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at              TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS data_purge_requested_at TIMESTAMPTZ;

-- Soft-delete index: active user lookups stay fast
CREATE INDEX IF NOT EXISTS idx_users_not_deleted
  ON public.users (id)
  WHERE deleted_at IS NULL;

-- ─── Audit log retention ──────────────────────────────────────────────────────
-- Called via pg_cron, a scheduled cloud function, or a nightly worker job.
-- Retention windows:
--   admin_audit_logs  : 90 days
--   payment_webhooks  : 30 days
--   notification_queue: 60 days (sent/failed/skipped only)

CREATE OR REPLACE FUNCTION public.cleanup_expired_records()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.admin_audit_logs
    WHERE created_at < NOW() - INTERVAL '90 days';

  DELETE FROM public.payment_webhooks
    WHERE received_at < NOW() - INTERVAL '30 days';

  DELETE FROM public.notification_queue
    WHERE status IN ('sent', 'skipped', 'failed')
      AND created_at < NOW() - INTERVAL '60 days';
END;
$$;

-- ─── GDPR: hard-purge function ────────────────────────────────────────────────
-- Removes all PII for a deleted user after the retention window.
-- Caller: a background worker that processes data_purge_requested_at rows older than 30 days.

CREATE OR REPLACE FUNCTION public.purge_user_data(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Anonymise profile (keep row for referential integrity but strip PII)
  UPDATE public.profiles
    SET display_name = 'Deleted User',
        username     = 'deleted_' || LEFT(p_user_id::text, 8),
        bio          = NULL,
        avatar_url   = NULL,
        cover_url    = NULL
  WHERE user_id = p_user_id;

  -- Nullify PII on user row
  UPDATE public.users
    SET email         = NULL,
        phone         = NULL,
        date_of_birth = NULL,
        country_code  = NULL,
        updated_at    = NOW()
  WHERE id = p_user_id;

  -- Remove device tokens (PII linked to physical device)
  DELETE FROM public.device_tokens WHERE user_id = p_user_id;
END;
$$;
