-- ── Admin Analytics RPCs ──────────────────────────────────────────────────────
-- These functions are called exclusively by the API with the service-role key.
-- No RLS needed; they aggregate data across all users.

-- ── admin_revenue_series ──────────────────────────────────────────────────────
-- Returns a time-series of platform revenue grouped by period (day/week/month).
-- Uses wallet_ledger credits for payable_usd wallet as the revenue signal.

CREATE OR REPLACE FUNCTION admin_revenue_series(
  p_from  timestamptz,
  p_to    timestamptz,
  p_trunc text         -- 'day', 'week', or 'month'
)
RETURNS TABLE (
  period          text,
  gross_revenue   numeric,
  transactions    bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    date_trunc(p_trunc, created_at)::date::text  AS period,
    SUM(amount)                                  AS gross_revenue,
    COUNT(*)                                     AS transactions
  FROM wallet_ledger
  WHERE entry_type  = 'credit'
    AND wallet_type = 'payable_usd'
    AND created_at >= p_from
    AND created_at <= p_to
  GROUP BY date_trunc(p_trunc, created_at)
  ORDER BY 1 ASC;
$$;

-- ── admin_top_creators ────────────────────────────────────────────────────────
-- Returns the top N creators by net earnings in the given date range,
-- with their active subscriber count.

CREATE OR REPLACE FUNCTION admin_top_creators(
  p_from  timestamptz,
  p_to    timestamptz,
  p_limit int DEFAULT 20
)
RETURNS TABLE (
  rank         bigint,
  creator_id   uuid,
  display_name text,
  username     text,
  avatar_url   text,
  earnings     numeric,
  subscribers  bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH earnings_cte AS (
    SELECT
      user_id              AS creator_id,
      SUM(amount)          AS earnings
    FROM wallet_ledger
    WHERE entry_type  = 'credit'
      AND wallet_type = 'payable_usd'
      AND created_at >= p_from
      AND created_at <= p_to
    GROUP BY user_id
  ),
  subs_cte AS (
    SELECT creator_id, COUNT(*) AS subscribers
    FROM subscriptions
    WHERE status = 'active'
    GROUP BY creator_id
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY e.earnings DESC) AS rank,
    p.user_id                                    AS creator_id,
    p.display_name,
    p.username,
    p.avatar_url,
    COALESCE(e.earnings, 0)                      AS earnings,
    COALESCE(s.subscribers, 0)                   AS subscribers
  FROM earnings_cte e
  JOIN profiles p ON p.user_id = e.creator_id
  LEFT JOIN subs_cte s ON s.creator_id = e.creator_id
  ORDER BY e.earnings DESC
  LIMIT p_limit;
$$;

-- Revoke public execute — API uses service-role key which bypasses RLS but
-- we still don't want anon/authenticated roles calling these directly.
REVOKE EXECUTE ON FUNCTION admin_revenue_series(timestamptz, timestamptz, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION admin_top_creators(timestamptz, timestamptz, int)    FROM PUBLIC;
