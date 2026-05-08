-- 022_crisis_mode.sql
-- Adds system kill-switch flags for Crisis Mode and a DMCA/takedown log table.

-- ─── Crisis mode feature flags ────────────────────────────────────────────────

INSERT INTO public.feature_flags (key, is_enabled, description, updated_at)
VALUES
  ('system.uploads_enabled',   true,  'Allow new media uploads. Disable during incidents.',                  NOW()),
  ('system.payments_enabled',  true,  'Allow payment initiation. Disable during incidents.',                 NOW()),
  ('system.streaming_enabled', true,  'Allow live stream creation. Disable during incidents.',               NOW()),
  ('system.crisis_mode',       false, 'Master crisis mode flag. Toggles all three above at once.',           NOW())
ON CONFLICT (key) DO NOTHING;

-- ─── DMCA / takedown log ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.dmca_takedowns (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id        UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
  post_id         UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  reported_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actioned_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reason          TEXT NOT NULL,
  claimant_name   TEXT,
  claimant_email  TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'actioned', 'disputed', 'resolved')),
  actioned_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dmca_status ON public.dmca_takedowns (status, created_at DESC);
