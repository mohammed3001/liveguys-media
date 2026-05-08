-- 009_media_upload_pipeline.sql
-- Extends media_assets and posts for upload lifecycle + processing pipeline

-- ─── Extend media_assets ──────────────────────────────────────────────────────

ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS upload_id        TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS user_id          UUID REFERENCES public.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS status           TEXT NOT NULL DEFAULT 'uploading'
                                            CHECK (status IN ('uploading','uploaded','processing','ready','rejected','failed')),
  ADD COLUMN IF NOT EXISTS mime_type        TEXT,
  ADD COLUMN IF NOT EXISTS width            INT,
  ADD COLUMN IF NOT EXISTS height           INT,
  ADD COLUMN IF NOT EXISTS processing_error TEXT,
  ADD COLUMN IF NOT EXISTS retry_count      INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS processed_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS moderation_flags JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ─── Extend posts ─────────────────────────────────────────────────────────────

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS media_asset_id     UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS engagement_score   NUMERIC(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS save_count         INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS share_count        INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS published_at       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS country_restrictions TEXT[] NOT NULL DEFAULT '{}';

-- ─── Processing jobs ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.media_processing_jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  status         TEXT NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued','processing','completed','failed')),
  attempt        INT NOT NULL DEFAULT 1,
  max_attempts   INT NOT NULL DEFAULT 3,
  error          TEXT,
  started_at     TIMESTAMPTZ,
  completed_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Shares (reactions handles likes/saves; shares are separate) ──────────────

CREATE TABLE IF NOT EXISTS public.shares (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id    UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  platform   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Extend comments ──────────────────────────────────────────────────────────

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_id  UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS is_pinned  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS like_count INT NOT NULL DEFAULT 0;

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_media_assets_upload_id    ON public.media_assets(upload_id);
CREATE INDEX IF NOT EXISTS idx_media_assets_user_status  ON public.media_assets(user_id, status);
CREATE INDEX IF NOT EXISTS idx_media_processing_queued   ON public.media_processing_jobs(status, created_at)
  WHERE status IN ('queued', 'processing');
CREATE INDEX IF NOT EXISTS idx_posts_feed                ON public.posts(engagement_score DESC, created_at DESC)
  WHERE deleted_at IS NULL AND moderation_status = 'approved' AND visibility = 'public';
CREATE INDEX IF NOT EXISTS idx_posts_creator_pub         ON public.posts(creator_id, published_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_reactions_post_type       ON public.reactions(post_id, type);
CREATE INDEX IF NOT EXISTS idx_comments_post_thread      ON public.comments(post_id, parent_id NULLS FIRST, created_at);
CREATE INDEX IF NOT EXISTS idx_shares_post               ON public.shares(post_id);

-- ─── Engagement score recalculation ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.recalc_engagement(p_post_id UUID)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.posts
  SET engagement_score = (
    (like_count  * 1.0) +
    (comment_count * 2.0) +
    (save_count  * 3.0) +
    (share_count * 4.0) +
    (view_count  * 0.1)
  ) / GREATEST(EXTRACT(EPOCH FROM (NOW() - created_at)) / 3600.0, 1.0)
  WHERE id = p_post_id;
END;
$$;

-- ─── Counter trigger function ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_post_counters()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF TG_TABLE_NAME = 'reactions' THEN
      IF NEW.type = 'like' THEN
        UPDATE public.posts SET like_count  = like_count  + 1 WHERE id = NEW.post_id;
      ELSIF NEW.type = 'save' THEN
        UPDATE public.posts SET save_count  = save_count  + 1 WHERE id = NEW.post_id;
      END IF;
    ELSIF TG_TABLE_NAME = 'comments' AND NEW.deleted_at IS NULL THEN
      UPDATE public.posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
    ELSIF TG_TABLE_NAME = 'shares' THEN
      UPDATE public.posts SET share_count   = share_count  + 1 WHERE id = NEW.post_id;
    END IF;
    PERFORM public.recalc_engagement(NEW.post_id);
  ELSIF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'reactions' THEN
      IF OLD.type = 'like' THEN
        UPDATE public.posts SET like_count  = GREATEST(like_count  - 1, 0) WHERE id = OLD.post_id;
      ELSIF OLD.type = 'save' THEN
        UPDATE public.posts SET save_count  = GREATEST(save_count  - 1, 0) WHERE id = OLD.post_id;
      END IF;
    END IF;
    PERFORM public.recalc_engagement(OLD.post_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_reactions_counters ON public.reactions;
CREATE TRIGGER trg_reactions_counters
  AFTER INSERT OR DELETE ON public.reactions
  FOR EACH ROW EXECUTE FUNCTION public.update_post_counters();

DROP TRIGGER IF EXISTS trg_comments_counters ON public.comments;
CREATE TRIGGER trg_comments_counters
  AFTER INSERT ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.update_post_counters();

DROP TRIGGER IF EXISTS trg_shares_counters ON public.shares;
CREATE TRIGGER trg_shares_counters
  AFTER INSERT ON public.shares
  FOR EACH ROW EXECUTE FUNCTION public.update_post_counters();
