-- Migration: RevenueCat subscription sync table
-- Stores the latest state received via RC webhooks.
-- One row per (user_id, rc_product_id) pair; upserted on every webhook event.

CREATE TABLE IF NOT EXISTS revenuecat_subscriptions (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rc_event_id    text        NOT NULL,
  rc_product_id  text,
  entitlement_ids text[]     NOT NULL DEFAULT '{}',
  status         text        NOT NULL CHECK (status IN ('active', 'trial', 'cancelled', 'expired', 'billing_issue')),
  period_type    text,
  store          text,
  environment    text        NOT NULL DEFAULT 'production',
  purchased_at   timestamptz,
  expires_at     timestamptz,
  price_usd      numeric(10,4),
  currency       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT revenuecat_subscriptions_user_product_uq UNIQUE (user_id, rc_product_id)
);

-- Fast lookup by user when checking entitlements
CREATE INDEX IF NOT EXISTS idx_revenuecat_subscriptions_user_id
  ON revenuecat_subscriptions (user_id);

-- Filter by entitlement id (GIN index on the array column)
CREATE INDEX IF NOT EXISTS idx_revenuecat_subscriptions_entitlements
  ON revenuecat_subscriptions USING GIN (entitlement_ids);

-- Add denormalized RC fields to users table for ultra-fast entitlement checks
-- (updated by the webhook handler; invalidated automatically on expiry)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS rc_subscription_status text,
  ADD COLUMN IF NOT EXISTS rc_expires_at           timestamptz;

-- Row-level security: users can only read their own RC subscription rows
ALTER TABLE revenuecat_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "revenuecat_subscriptions_own_read" ON revenuecat_subscriptions;
CREATE POLICY "revenuecat_subscriptions_own_read"
  ON revenuecat_subscriptions
  FOR SELECT
  USING (auth.uid() = user_id);

-- Service role (backend/webhooks) has full access via the secret key,
-- which bypasses RLS automatically — no explicit policy needed.
