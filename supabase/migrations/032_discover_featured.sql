-- M1-01: Add is_featured columns for admin-curated discover sections.
-- Additive only — no NOT NULL without DEFAULT, zero downtime.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

-- Partial indexes: only index the TRUE rows (small set, fast queries)
CREATE INDEX IF NOT EXISTS idx_profiles_is_featured
  ON public.profiles (follower_count DESC)
  WHERE is_featured = true;

CREATE INDEX IF NOT EXISTS idx_posts_is_featured
  ON public.posts (created_at DESC)
  WHERE is_featured = true;

-- Index for engagement_score on public approved posts (used by trending_posts section)
CREATE INDEX IF NOT EXISTS idx_posts_discover_trending
  ON public.posts (engagement_score DESC, id DESC)
  WHERE visibility = 'public'
    AND moderation_status = 'approved'
    AND deleted_at IS NULL;
