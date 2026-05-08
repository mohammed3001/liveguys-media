-- 005_config_registry.sql
-- Platform config registry, feature flags, and admin audit logs

-- ─── Config Registry ──────────────────────────────────────────────────────────

CREATE TABLE public.app_config (
  key          TEXT PRIMARY KEY,
  value        JSONB NOT NULL,
  description  TEXT,
  category     TEXT NOT NULL DEFAULT 'general'
               CHECK (category IN ('general', 'payments', 'kyc', 'streaming', 'moderation', 'ads', 'notifications')),
  is_secret    BOOLEAN NOT NULL DEFAULT false,
  updated_by   UUID REFERENCES public.users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Feature Flags ────────────────────────────────────────────────────────────

CREATE TABLE public.feature_flags (
  key              TEXT PRIMARY KEY,
  is_enabled       BOOLEAN NOT NULL DEFAULT false,
  description      TEXT,
  allowed_regions  TEXT[] DEFAULT NULL,
  allowed_roles    TEXT[] DEFAULT NULL,
  rollout_pct      INT NOT NULL DEFAULT 100 CHECK (rollout_pct BETWEEN 0 AND 100),
  updated_by       UUID REFERENCES public.users(id),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Admin Audit Log ──────────────────────────────────────────────────────────

CREATE TABLE public.admin_audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    UUID NOT NULL REFERENCES public.users(id),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  before      JSONB,
  after       JSONB,
  ip_address  INET,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Seed Default Config ──────────────────────────────────────────────────────

INSERT INTO public.app_config (key, value, description, category) VALUES
  ('platform.commission_pct',         '15',                           'Platform commission percentage on all earnings',           'payments'),
  ('platform.min_payout_usd',         '20',                           'Minimum payout amount in USD',                             'payments'),
  ('platform.gift_multiplier',        '1.0',                          'Global gift credit multiplier (surge = 2.0)',               'payments'),
  ('platform.credits_per_usd',        '100',                          'Credits granted per 1 USD top-up',                         'payments'),
  ('kyc.min_face_match_score',        '0.80',                         'Minimum face match score to auto-approve KYC',             'kyc'),
  ('kyc.min_liveness_score',          '0.75',                         'Minimum liveness score to auto-approve KYC',               'kyc'),
  ('streaming.max_bitrate_kbps',      '4000',                         'Maximum ingest bitrate allowed (kbps)',                     'streaming'),
  ('streaming.private_room_default',  '100',                          'Default gift threshold to unlock private room',            'streaming'),
  ('moderation.auto_reject_score',    '0.95',                         'NSFW confidence score triggering auto-reject',             'moderation'),
  ('moderation.manual_review_score',  '0.70',                         'NSFW confidence score triggering manual review queue',     'moderation'),
  ('ads.cpm_floor_usd',               '0.50',                         'Minimum CPM floor price for ads in USD',                   'ads'),
  ('notifications.fcm_enabled',       'true',                         'Enable Firebase Cloud Messaging push notifications',       'notifications');

-- ─── Seed Default Feature Flags ───────────────────────────────────────────────

INSERT INTO public.feature_flags (key, is_enabled, description, allowed_roles) VALUES
  ('adult_content',           false,  'Allow adult content creation and viewing',          '{"creator","viewer"}'),
  ('crypto_payments',         true,   'Enable cryptocurrency payment gateways',             NULL),
  ('gift_surge_events',       false,  'Allow admin to trigger 2× gift multiplier events',  '{"admin"}'),
  ('creator_bonds',           false,  'Fan annual subscription at 30% discount',           NULL),
  ('season_pass',             false,  'Monthly bundle pass (private streams + content)',   NULL),
  ('duet_react',              false,  'Viewer side-by-side video reaction (TikTok-style)', NULL),
  ('challenge_engine',        false,  'Hashtag challenge system with pooled gifts',         NULL),
  ('ai_highlight_clips',      false,  'Auto-generate 60s highlight after stream ends',     NULL),
  ('churn_predictor',         false,  'AI flags subscribers likely to cancel in 7 days',   NULL),
  ('voice_fraud_detection',   false,  'Real-time deepfake audio detection in streams',     NULL),
  ('behavioral_biometrics',   false,  'Bot detection via tap pressure / scroll speed',     NULL),
  ('split_key_watermarking',  false,  'Per-viewer imperceptible stream watermarking',      NULL),
  ('collab_revenue_split',    false,  'Co-post earnings auto-split between two creators',  NULL),
  ('dynamic_ppv_pricing',     false,  'PPV price increases as demand grows',               NULL),
  ('creator_referral_ladder', false,  'Creator earns 5% of referred creator revenue',      NULL);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX idx_admin_audit_logs_admin_id  ON public.admin_audit_logs(admin_id);
CREATE INDEX idx_admin_audit_logs_created   ON public.admin_audit_logs(created_at DESC);
CREATE INDEX idx_app_config_category        ON public.app_config(category);
