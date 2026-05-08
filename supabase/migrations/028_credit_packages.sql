-- Migration: 028_credit_packages
-- Creates the credit_packages table for admin-managed credit bundles
-- that users can purchase to fund gifts, PPV, and tipped content.

CREATE TABLE IF NOT EXISTS credit_packages (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  name               TEXT          NOT NULL,
  credits            INTEGER       NOT NULL CHECK (credits > 0),
  price_usd          NUMERIC(10,2) NOT NULL CHECK (price_usd > 0),
  currency           TEXT          NOT NULL DEFAULT 'USD',
  gateway_product_id TEXT,
  is_active          BOOLEAN       NOT NULL DEFAULT TRUE,
  sort_order         INTEGER       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at on row change
CREATE OR REPLACE TRIGGER credit_packages_updated_at
  BEFORE UPDATE ON credit_packages
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Index for ordered listing (primary query pattern)
CREATE INDEX idx_credit_packages_sort_order ON credit_packages (sort_order ASC);

-- Index for active packages only (buyer-facing query pattern)
CREATE INDEX idx_credit_packages_active ON credit_packages (is_active) WHERE is_active = TRUE;

-- ─── Row-Level Security ────────────────────────────────────────────────────────

ALTER TABLE credit_packages ENABLE ROW LEVEL SECURITY;

-- Admins have full access
CREATE POLICY credit_packages_admin_all ON credit_packages
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
        AND users.role = 'admin'
    )
  );

-- Authenticated users can read active packages
CREATE POLICY credit_packages_users_read ON credit_packages
  FOR SELECT
  TO authenticated
  USING (is_active = TRUE);
