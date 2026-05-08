-- Migration 019: Ads — campaigns, creatives, impressions, budget enforcement

-- ─── ad_campaigns ─────────────────────────────────────────────────────────────

CREATE TABLE public.ad_campaigns (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_id        UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name                 TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  budget_credits       INT         NOT NULL CHECK (budget_credits > 0),
  spent_credits        INT         NOT NULL DEFAULT 0 CHECK (spent_credits >= 0),
  daily_budget_credits INT         CHECK (daily_budget_credits > 0),
  daily_spent_credits  INT         NOT NULL DEFAULT 0 CHECK (daily_spent_credits >= 0),
  daily_reset_at       TIMESTAMPTZ NOT NULL DEFAULT date_trunc('day', now()),
  status               TEXT        NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  starts_at            TIMESTAMPTZ,
  ends_at              TIMESTAMPTZ,
  targeting            JSONB       NOT NULL DEFAULT '{}',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_campaigns_advertiser ON public.ad_campaigns(advertiser_id);
CREATE INDEX idx_campaigns_active     ON public.ad_campaigns(status, starts_at, ends_at)
  WHERE status = 'active';

-- ─── ad_creatives ─────────────────────────────────────────────────────────────

CREATE TABLE public.ad_creatives (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id      UUID        NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  title            TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  cta_text         TEXT        NOT NULL CHECK (char_length(cta_text) BETWEEN 1 AND 30),
  image_url        TEXT        NOT NULL,
  click_url        TEXT        NOT NULL,
  placement        TEXT        NOT NULL CHECK (placement IN ('in_feed', 'banner', 'overlay')),
  review_status    TEXT        NOT NULL DEFAULT 'pending'
                   CHECK (review_status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_by      UUID        REFERENCES public.users(id),
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_creatives_campaign ON public.ad_creatives(campaign_id);
CREATE INDEX idx_creatives_serve    ON public.ad_creatives(placement, review_status)
  WHERE review_status = 'approved';

-- ─── ad_impressions ───────────────────────────────────────────────────────────

CREATE TABLE public.ad_impressions (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creative_id  UUID        NOT NULL REFERENCES public.ad_creatives(id),
  campaign_id  UUID        NOT NULL REFERENCES public.ad_campaigns(id),
  user_id      UUID        REFERENCES public.users(id),
  context_type TEXT        CHECK (context_type IN ('feed', 'profile', 'session')),
  context_id   UUID,
  cost_credits INT         NOT NULL DEFAULT 1 CHECK (cost_credits > 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_impressions_campaign  ON public.ad_impressions(campaign_id, created_at DESC);
CREATE INDEX idx_impressions_creative  ON public.ad_impressions(creative_id, created_at DESC);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.ad_campaigns  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_creatives  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_impressions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaigns_own_all"    ON public.ad_campaigns  FOR ALL    USING (advertiser_id = auth.uid());
CREATE POLICY "creatives_own_all"    ON public.ad_creatives  FOR ALL    USING (
  campaign_id IN (SELECT id FROM public.ad_campaigns WHERE advertiser_id = auth.uid())
);
CREATE POLICY "impressions_own_read" ON public.ad_impressions FOR SELECT USING (
  campaign_id IN (SELECT id FROM public.ad_campaigns WHERE advertiser_id = auth.uid())
);

-- ─── spend_ad_budget RPC ──────────────────────────────────────────────────────
-- Atomically checks campaign and daily budget, records impression.
-- Resets daily counter if last reset was before today.
-- Returns: SUCCESS | BUDGET_EXHAUSTED | DAILY_BUDGET_EXHAUSTED | CAMPAIGN_INACTIVE

CREATE OR REPLACE FUNCTION public.spend_ad_budget(
  p_creative_id  UUID,
  p_user_id      UUID DEFAULT NULL,
  p_context_type TEXT DEFAULT NULL,
  p_context_id   UUID DEFAULT NULL,
  p_cost_credits INT  DEFAULT 1
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_campaign RECORD;
  v_today    TIMESTAMPTZ := date_trunc('day', now());
BEGIN
  -- Fetch creative's campaign and lock it
  SELECT c.id, c.status, c.budget_credits, c.spent_credits,
         c.daily_budget_credits, c.daily_spent_credits, c.daily_reset_at,
         c.starts_at, c.ends_at
  INTO v_campaign
  FROM public.ad_creatives cr
  JOIN public.ad_campaigns  c ON c.id = cr.campaign_id
  WHERE cr.id = p_creative_id
    AND cr.review_status = 'approved'
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RETURN 'CAMPAIGN_INACTIVE';
  END IF;

  IF v_campaign.status != 'active' THEN
    RETURN 'CAMPAIGN_INACTIVE';
  END IF;

  IF v_campaign.starts_at IS NOT NULL AND v_campaign.starts_at > now() THEN
    RETURN 'CAMPAIGN_INACTIVE';
  END IF;

  IF v_campaign.ends_at IS NOT NULL AND v_campaign.ends_at < now() THEN
    RETURN 'CAMPAIGN_INACTIVE';
  END IF;

  -- Reset daily counter if it's a new day
  IF v_campaign.daily_reset_at < v_today THEN
    UPDATE public.ad_campaigns
    SET daily_spent_credits = 0, daily_reset_at = v_today, updated_at = now()
    WHERE id = v_campaign.id;
    v_campaign.daily_spent_credits := 0;
  END IF;

  -- Check total budget
  IF v_campaign.spent_credits + p_cost_credits > v_campaign.budget_credits THEN
    -- Auto-pause campaign when budget exhausted
    UPDATE public.ad_campaigns SET status = 'ended', updated_at = now() WHERE id = v_campaign.id;
    RETURN 'BUDGET_EXHAUSTED';
  END IF;

  -- Check daily budget
  IF v_campaign.daily_budget_credits IS NOT NULL
     AND v_campaign.daily_spent_credits + p_cost_credits > v_campaign.daily_budget_credits THEN
    RETURN 'DAILY_BUDGET_EXHAUSTED';
  END IF;

  -- Deduct budget
  UPDATE public.ad_campaigns
  SET spent_credits       = spent_credits + p_cost_credits,
      daily_spent_credits = daily_spent_credits + p_cost_credits,
      updated_at          = now()
  WHERE id = v_campaign.id;

  -- Record impression
  INSERT INTO public.ad_impressions
    (creative_id, campaign_id, user_id, context_type, context_id, cost_credits)
  VALUES
    (p_creative_id, v_campaign.id, p_user_id, p_context_type, p_context_id, p_cost_credits);

  RETURN 'SUCCESS';
END;
$$;
