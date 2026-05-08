-- 003_kyc_schema.sql
-- Didit KYC workflows and submissions

CREATE TABLE public.kyc_workflows (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT NOT NULL,
  country_codes       TEXT[] NOT NULL DEFAULT '{}',
  account_types       TEXT[] NOT NULL DEFAULT '{"creator"}',
  required_docs       TEXT[] NOT NULL DEFAULT '{"national_id"}',
  requires_selfie     BOOLEAN NOT NULL DEFAULT true,
  requires_liveness   BOOLEAN NOT NULL DEFAULT true,
  min_age             INT NOT NULL DEFAULT 18,
  triggers            TEXT[] NOT NULL DEFAULT '{"monetization"}',
  is_active           BOOLEAN NOT NULL DEFAULT true,
  didit_workflow_id   TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.kyc_submissions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.users(id),
  workflow_id         UUID REFERENCES public.kyc_workflows(id),
  didit_session_id    TEXT UNIQUE,
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'approved', 'rejected', 'expired', 'manual_review')),
  doc_type            TEXT,
  country_of_issue    CHAR(2),
  extracted_name      TEXT,
  extracted_dob       DATE,
  extracted_nationality CHAR(2),
  face_match_score    NUMERIC(5,4),
  liveness_score      NUMERIC(5,4),
  didit_result        JSONB,
  reviewer_id         UUID REFERENCES public.users(id),
  reviewer_notes      TEXT,
  retry_count         INT NOT NULL DEFAULT 0,
  expires_at          TIMESTAMPTZ,
  submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at         TIMESTAMPTZ
);

CREATE TABLE public.kyc_audit_trail (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id    UUID NOT NULL REFERENCES public.kyc_submissions(id),
  action           TEXT NOT NULL,
  actor_id         UUID REFERENCES public.users(id),
  actor_type       TEXT CHECK (actor_type IN ('system', 'admin', 'didit_webhook')),
  before_status    TEXT,
  after_status     TEXT,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX idx_kyc_user_id ON public.kyc_submissions(user_id);
CREATE INDEX idx_kyc_status ON public.kyc_submissions(status);
CREATE INDEX idx_kyc_manual_review ON public.kyc_submissions(submitted_at) WHERE status = 'manual_review';

-- ─── Seed Default Workflows ───────────────────────────────────────────────────

INSERT INTO public.kyc_workflows (name, country_codes, account_types, required_docs, requires_selfie, requires_liveness, min_age, triggers) VALUES
  ('Iraq Creator KYC',  '{"IQ"}', '{"creator"}', '{"national_id"}', true, true, 18, '{"monetization","adult_content"}'),
  ('Global Creator KYC','{}',     '{"creator"}', '{"passport"}',    true, true, 18, '{"monetization"}');

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.kyc_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "kyc_own_read" ON public.kyc_submissions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "kyc_own_insert" ON public.kyc_submissions FOR INSERT WITH CHECK (user_id = auth.uid());
