-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 034: Stories + Story Views
-- Phase V1 — Content Creation Ecosystem
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Stories table ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stories (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id        UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_url         TEXT        NOT NULL,
  media_type        TEXT        NOT NULL DEFAULT 'image'
                                CHECK (media_type IN ('image', 'video')),
  thumbnail_url     TEXT,
  caption           TEXT        CHECK (char_length(caption) <= 200),
  moderation_status TEXT        NOT NULL DEFAULT 'approved'
                                CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  is_hidden         BOOLEAN     NOT NULL DEFAULT FALSE,
  view_count        INTEGER     NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
  deleted_at        TIMESTAMPTZ
);

-- ── Story views table ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS story_views (
  story_id  UUID        NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, viewer_id)
);

-- ── Indexes ───────────────────────────────────────────────────────────────────
-- Fast lookup of active stories for a creator
CREATE INDEX IF NOT EXISTS idx_stories_creator_expires
  ON stories (creator_id, expires_at)
  WHERE deleted_at IS NULL;

-- Cleanup job: find expired stories quickly
CREATE INDEX IF NOT EXISTS idx_stories_expires_cleanup
  ON stories (expires_at)
  WHERE deleted_at IS NULL;

-- Admin moderation queue
CREATE INDEX IF NOT EXISTS idx_stories_moderation_status
  ON stories (moderation_status, created_at DESC)
  WHERE deleted_at IS NULL;

-- Find all stories a viewer has already seen
CREATE INDEX IF NOT EXISTS idx_story_views_viewer
  ON story_views (viewer_id);

-- ── Row Level Security ────────────────────────────────────────────────────────
ALTER TABLE stories     ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_views ENABLE ROW LEVEL SECURITY;

-- Public: anyone can SELECT active, non-hidden, approved stories
CREATE POLICY "stories_select_active"
  ON stories FOR SELECT
  USING (
    expires_at > NOW()
    AND deleted_at IS NULL
    AND is_hidden = FALSE
    AND moderation_status = 'approved'
  );

-- Creator can always SELECT their own stories (for management)
CREATE POLICY "stories_select_own"
  ON stories FOR SELECT
  USING (creator_id = auth.uid());

-- Creator can INSERT their own stories
CREATE POLICY "stories_insert_own"
  ON stories FOR INSERT
  WITH CHECK (creator_id = auth.uid());

-- Creator can soft-delete (UPDATE deleted_at) their own stories
CREATE POLICY "stories_update_own"
  ON stories FOR UPDATE
  USING (creator_id = auth.uid());

-- Authenticated users can record their own views
CREATE POLICY "story_views_insert_authenticated"
  ON story_views FOR INSERT
  WITH CHECK (viewer_id = auth.uid());

-- Users can see their own view records
CREATE POLICY "story_views_select_own"
  ON story_views FOR SELECT
  USING (viewer_id = auth.uid());

-- ── view_count auto-increment trigger ────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_story_view_count()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE stories SET view_count = view_count + 1 WHERE id = NEW.story_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_story_view_count ON story_views;
CREATE TRIGGER trg_story_view_count
  AFTER INSERT ON story_views
  FOR EACH ROW EXECUTE FUNCTION fn_story_view_count();
