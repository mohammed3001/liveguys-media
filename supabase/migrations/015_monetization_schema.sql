-- Migration 015: Monetization schema — subscriptions, PPV, tips, payouts, ledger

-- ─── wallet_ledger ────────────────────────────────────────────────────────────
-- Append-only audit trail for every balance change.
-- running_balance is the wallet balance immediately after this entry,
-- computed inside the RPC (same transaction) — always accurate.

CREATE TABLE public.wallet_ledger (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES public.users(id),
  entry_type      TEXT        NOT NULL CHECK (entry_type IN ('credit', 'debit', 'lock', 'unlock')),
  wallet_type     TEXT        NOT NULL CHECK (wallet_type IN ('credits', 'payable_usd')),
  amount          NUMERIC(14,4) NOT NULL CHECK (amount > 0),
  running_balance NUMERIC(14,4) NOT NULL,
  ref_type        TEXT,
  ref_id          UUID,
  description     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wallet_ledger_user ON public.wallet_ledger(user_id, created_at DESC);
CREATE INDEX idx_wallet_ledger_ref  ON public.wallet_ledger(ref_type, ref_id) WHERE ref_id IS NOT NULL;

-- ─── Platform fee config entries ──────────────────────────────────────────────

INSERT INTO public.app_config (key, value, description, category) VALUES
  ('platform.subscription_fee_pct', '20', 'Platform fee % on subscription revenue',   'payments'),
  ('platform.ppv_fee_pct',          '20', 'Platform fee % on PPV revenue',             'payments'),
  ('platform.tip_fee_pct',          '15', 'Platform fee % on tip revenue',             'payments')
ON CONFLICT (key) DO NOTHING;

-- ─── creator_subscription_tiers ───────────────────────────────────────────────

CREATE TABLE public.creator_subscription_tiers (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  slug          TEXT        NOT NULL,
  label         TEXT        NOT NULL,
  price_credits INT         NOT NULL CHECK (price_credits > 0),
  benefits      TEXT[]      NOT NULL DEFAULT '{}',
  is_active     BOOLEAN     NOT NULL DEFAULT true,
  sort_order    INT         NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (creator_id, slug)
);

CREATE INDEX idx_tiers_creator ON public.creator_subscription_tiers(creator_id, sort_order)
  WHERE is_active = true;

-- ─── Alter subscriptions ──────────────────────────────────────────────────────
-- Add credits-based pricing columns alongside existing fiat price.
-- next_renewal already exists and serves as current_period_ends_at.

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS tier_id              UUID REFERENCES public.creator_subscription_tiers(id),
  ADD COLUMN IF NOT EXISTS price_credits        INT,
  ADD COLUMN IF NOT EXISTS platform_fee_pct     NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  ADD COLUMN IF NOT EXISTS grace_period_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renewed_count        INT NOT NULL DEFAULT 0;

-- ─── subscription_events ──────────────────────────────────────────────────────

CREATE TABLE public.subscription_events (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID        NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  event_type      TEXT        NOT NULL
                  CHECK (event_type IN ('created', 'renewed', 'renewal_failed', 'cancelled', 'expired', 'reactivated')),
  amount_credits  INT         NOT NULL DEFAULT 0,
  platform_cut    INT         NOT NULL DEFAULT 0,
  creator_cut     INT         NOT NULL DEFAULT 0,
  triggered_by    TEXT        NOT NULL CHECK (triggered_by IN ('user', 'worker', 'admin')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sub_events_sub ON public.subscription_events(subscription_id, created_at DESC);

-- ─── ppv_purchases ────────────────────────────────────────────────────────────
-- UNIQUE constraint is the hard idempotency guard — no double purchase possible.

CREATE TABLE public.ppv_purchases (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id             UUID        NOT NULL REFERENCES public.users(id),
  content_type         TEXT        NOT NULL CHECK (content_type IN ('post', 'session')),
  content_id           UUID        NOT NULL,
  creator_id           UUID        NOT NULL REFERENCES public.users(id),
  price_credits        INT         NOT NULL CHECK (price_credits > 0),
  platform_cut_credits INT         NOT NULL CHECK (platform_cut_credits >= 0),
  creator_cut_credits  INT         NOT NULL CHECK (creator_cut_credits >= 0),
  purchased_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at           TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_ppv_buyer_content ON public.ppv_purchases(buyer_id, content_type, content_id);
CREATE INDEX idx_ppv_content ON public.ppv_purchases(content_type, content_id);

-- ─── tips ─────────────────────────────────────────────────────────────────────

CREATE TABLE public.tips (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id            UUID        NOT NULL REFERENCES public.users(id),
  creator_id           UUID        NOT NULL REFERENCES public.users(id),
  amount_credits       INT         NOT NULL CHECK (amount_credits > 0),
  platform_cut_credits INT         NOT NULL CHECK (platform_cut_credits >= 0),
  creator_cut_credits  INT         NOT NULL CHECK (creator_cut_credits >= 0),
  message              TEXT        CHECK (char_length(message) <= 200),
  post_id              UUID        REFERENCES public.posts(id),
  session_id           UUID        REFERENCES public.live_sessions(id),
  sent_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tips_sender  ON public.tips(sender_id,  sent_at DESC);
CREATE INDEX idx_tips_creator ON public.tips(creator_id, sent_at DESC);

-- ─── Alter payouts ────────────────────────────────────────────────────────────

ALTER TABLE public.payouts
  ADD COLUMN IF NOT EXISTS retry_count         INT         NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_by         UUID        REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS approved_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes               TEXT,
  ADD COLUMN IF NOT EXISTS min_payout_snapshot NUMERIC(14,4);

ALTER TABLE public.payouts DROP CONSTRAINT IF EXISTS payouts_status_check;
ALTER TABLE public.payouts ADD CONSTRAINT payouts_status_check
  CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'rejected'));

-- ─── PPV on live sessions ─────────────────────────────────────────────────────

ALTER TABLE public.live_sessions
  ADD COLUMN IF NOT EXISTS ppv_price_credits INT CHECK (ppv_price_credits > 0);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.wallet_ledger              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_subscription_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppv_purchases              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tips                       ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ledger_own_read"    ON public.wallet_ledger              FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "tiers_public_read"  ON public.creator_subscription_tiers FOR SELECT USING (is_active = true);
CREATE POLICY "tiers_own_write"    ON public.creator_subscription_tiers FOR ALL   USING (creator_id = auth.uid());
CREATE POLICY "sub_events_own"     ON public.subscription_events        FOR SELECT USING (
  subscription_id IN (SELECT id FROM public.subscriptions WHERE subscriber_id = auth.uid() OR creator_id = auth.uid())
);
CREATE POLICY "ppv_own_read"       ON public.ppv_purchases              FOR SELECT USING (buyer_id = auth.uid());
CREATE POLICY "tips_own_read"      ON public.tips                       FOR SELECT USING (sender_id = auth.uid() OR creator_id = auth.uid());
