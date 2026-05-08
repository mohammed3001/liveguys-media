-- 002_payments_schema.sql
-- Multi-gateway payment system

-- ─── Gateway Registry ─────────────────────────────────────────────────────────

CREATE TABLE public.payment_gateways (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  TEXT UNIQUE NOT NULL,
  name                  TEXT NOT NULL,
  type                  TEXT NOT NULL CHECK (type IN ('local_iraqi', 'crypto', 'international')),
  is_active             BOOLEAN NOT NULL DEFAULT false,
  priority              INT NOT NULL DEFAULT 99,
  supported_countries   TEXT[] NOT NULL DEFAULT '{}',
  supported_currencies  TEXT[] NOT NULL DEFAULT '{}',
  supported_operations  TEXT[] NOT NULL DEFAULT '{}',
  config_schema         JSONB,
  fees                  JSONB NOT NULL DEFAULT '{"percentage": 0, "fixed": 0, "currency": "USD", "min": 0, "max": 0}',
  webhook_secret_ref    TEXT,
  webhook_url           TEXT,
  logo_url              TEXT,
  docs_url              TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Routing Rules ────────────────────────────────────────────────────────────

CREATE TABLE public.payment_routing_rules (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  priority                 INT NOT NULL DEFAULT 50,
  name                     TEXT NOT NULL,
  is_active                BOOLEAN NOT NULL DEFAULT true,
  conditions               JSONB NOT NULL DEFAULT '{}',
  gateway_code             TEXT NOT NULL REFERENCES public.payment_gateways(code),
  fallback_gateway_codes   TEXT[] NOT NULL DEFAULT '{}',
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Wallets ──────────────────────────────────────────────────────────────────

CREATE TABLE public.wallets (
  user_id         UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  balance_credits NUMERIC(14,4) NOT NULL DEFAULT 0,
  balance_payable_usd NUMERIC(14,4) NOT NULL DEFAULT 0,
  locked_balance  NUMERIC(14,4) NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Transactions ─────────────────────────────────────────────────────────────

CREATE TABLE public.payment_transactions (
  id                    UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES public.users(id),
  creator_id            UUID REFERENCES public.users(id),
  gateway_code          TEXT NOT NULL,
  gateway_ref           TEXT,
  operation_type        TEXT NOT NULL,
  amount                NUMERIC(14,4) NOT NULL,
  currency              TEXT NOT NULL,
  platform_fee          NUMERIC(14,4),
  net_amount            NUMERIC(14,4),
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'refunded', 'disputed')),
  metadata              JSONB NOT NULL DEFAULT '{}',
  error_message         TEXT,
  retry_count           INT NOT NULL DEFAULT 0,
  webhook_received_at   TIMESTAMPTZ,
  reconciled_at         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE public.payment_transactions_2025 PARTITION OF public.payment_transactions
  FOR VALUES FROM ('2025-01-01') TO ('2026-01-01');
CREATE TABLE public.payment_transactions_2026 PARTITION OF public.payment_transactions
  FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');

-- ─── Webhooks ─────────────────────────────────────────────────────────────────

CREATE TABLE public.payment_webhooks (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_code   TEXT NOT NULL,
  received_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload_hash   TEXT NOT NULL,
  raw_payload    JSONB NOT NULL,
  is_processed   BOOLEAN NOT NULL DEFAULT false,
  transaction_id UUID,
  error_message  TEXT
);

-- ─── Retry Queue ──────────────────────────────────────────────────────────────

CREATE TABLE public.payment_retry_queue (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id   UUID NOT NULL,
  gateway_code     TEXT NOT NULL,
  next_attempt_at  TIMESTAMPTZ NOT NULL,
  attempt_count    INT NOT NULL DEFAULT 0,
  max_attempts     INT NOT NULL DEFAULT 3,
  last_error       TEXT,
  is_resolved      BOOLEAN NOT NULL DEFAULT false
);

-- ─── Reconciliation ───────────────────────────────────────────────────────────

CREATE TABLE public.payment_reconciliation_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_code     TEXT NOT NULL,
  period_start     TIMESTAMPTZ NOT NULL,
  period_end       TIMESTAMPTZ NOT NULL,
  expected_count   INT,
  actual_count     INT,
  expected_volume  NUMERIC(14,4),
  actual_volume    NUMERIC(14,4),
  discrepancies    JSONB NOT NULL DEFAULT '[]',
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'matched', 'discrepancy')),
  reviewed_by      UUID REFERENCES public.users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Payouts ──────────────────────────────────────────────────────────────────

CREATE TABLE public.payouts (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id                UUID NOT NULL REFERENCES public.users(id),
  gateway_code              TEXT NOT NULL,
  amount                    NUMERIC(14,4) NOT NULL,
  currency                  TEXT NOT NULL,
  platform_fee              NUMERIC(14,4),
  net_amount                NUMERIC(14,4),
  status                    TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  gateway_ref               TEXT,
  payout_account_snapshot   JSONB,
  scheduled_at              TIMESTAMPTZ,
  processed_at              TIMESTAMPTZ,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Gift Catalog ─────────────────────────────────────────────────────────────

CREATE TABLE public.gifts_catalog (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 TEXT NOT NULL,
  icon_url             TEXT NOT NULL,
  credit_cost          INT NOT NULL,
  is_active            BOOLEAN NOT NULL DEFAULT true,
  country_restrictions TEXT[] DEFAULT '{}',
  sort_order           INT NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- gift_transactions is defined in 013_gifts_private_rooms.sql

-- ─── Subscriptions ────────────────────────────────────────────────────────────

CREATE TABLE public.subscriptions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id  UUID NOT NULL REFERENCES public.users(id),
  creator_id     UUID NOT NULL REFERENCES public.users(id),
  tier           TEXT NOT NULL DEFAULT 'basic',
  status         TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'cancelled', 'expired', 'past_due')),
  started_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_renewal   TIMESTAMPTZ,
  price          NUMERIC(10,2) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  gateway_code   TEXT,
  gateway_sub_ref TEXT,
  UNIQUE (subscriber_id, creator_id)
);

-- ─── Seed Payment Gateways ────────────────────────────────────────────────────

INSERT INTO public.payment_gateways (code, name, type, supported_countries, supported_currencies, supported_operations, docs_url, priority) VALUES
  ('aps',        'APS',              'local_iraqi', '{"IQ"}', '{"IQD","USD"}', '{"topup","subscription","ppv","tip"}',       'https://www.aps.iq/ar/',       10),
  ('switch',     'Switch',           'local_iraqi', '{"IQ"}', '{"IQD"}',       '{"topup","payment_link"}',                    'https://switch.com.iq/',       20),
  ('amwal',      'Amwal',            'local_iraqi', '{"IQ"}', '{"IQD","USD"}', '{"topup","subscription"}',                    'https://amwalps.iq/',          30),
  ('areeba',     'Areeba',           'local_iraqi', '{"IQ"}', '{"IQD","USD"}', '{"topup","subscription","ppv"}',             'https://www.areeba.iq',        40),
  ('yb_service', 'YB Service',       'local_iraqi', '{"IQ"}', '{"IQD"}',       '{"topup","payment_link"}',                    'https://www.ybservice.iq/',    50),
  ('tabadul',    'Tabadul',          'local_iraqi', '{"IQ"}', '{"IQD"}',       '{"topup"}',                                   'https://tabadul.iq/',          60),
  ('al_qaseh',   'Al-Qaseh',         'local_iraqi', '{"IQ"}', '{"IQD"}',       '{"topup","payout"}',                          'https://alqaseh.iq/',          70),
  ('coinbase',   'Coinbase Commerce','crypto',       '{}',     '{"USDC","USDT","BTC","ETH"}', '{"topup","subscription","ppv"}','https://www.coinbase.com/',   80),
  ('cryptomus',  'Cryptomus',        'crypto',       '{}',     '{"USDT","USDC","BTC","ETH","TRX"}', '{"topup","payout"}',     'https://cryptomus.com/',       90),
  ('heleket',    'Heleket',          'crypto',       '{}',     '{"USDT","BTC","ETH"}', '{"topup","payout"}',                  'https://heleket.com/',         100);

-- ─── Default Routing Rules ────────────────────────────────────────────────────

INSERT INTO public.payment_routing_rules (priority, name, conditions, gateway_code, fallback_gateway_codes) VALUES
  (10, 'Iraq IQD → APS',       '{"countries": ["IQ"], "currencies": ["IQD"]}', 'aps',      '{"areeba","amwal"}'),
  (20, 'Iraq USD → APS',       '{"countries": ["IQ"], "currencies": ["USD"]}', 'aps',      '{"areeba"}'),
  (30, 'Crypto USDT → Cryptomus', '{"currencies": ["USDT","USDC"]}',           'cryptomus', '{"heleket","coinbase"}'),
  (40, 'Crypto BTC/ETH → Coinbase', '{"currencies": ["BTC","ETH"]}',           'coinbase',  '{"cryptomus"}'),
  (99, 'Fallback → APS',       '{}',                                            'aps',      '{"areeba","coinbase"}');

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX idx_transactions_user_id ON public.payment_transactions(user_id);
CREATE INDEX idx_transactions_status ON public.payment_transactions(status);
CREATE INDEX idx_transactions_gateway ON public.payment_transactions(gateway_code);
CREATE INDEX idx_webhooks_gateway ON public.payment_webhooks(gateway_code, received_at DESC);
CREATE INDEX idx_webhooks_unprocessed ON public.payment_webhooks(is_processed) WHERE NOT is_processed;
-- idx_gift_transactions_session is created in 013_gifts_private_rooms.sql
CREATE INDEX idx_subscriptions_creator ON public.subscriptions(creator_id);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wallets_own" ON public.wallets FOR ALL USING (user_id = auth.uid());
CREATE POLICY "transactions_own_read" ON public.payment_transactions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "subscriptions_own_read" ON public.subscriptions FOR SELECT USING (subscriber_id = auth.uid() OR creator_id = auth.uid());
