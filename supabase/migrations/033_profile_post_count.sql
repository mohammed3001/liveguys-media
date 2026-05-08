-- Migration 033: add post_count to profiles
-- Counts only public + approved + non-deleted posts.
-- Maintained by trigger on posts INSERT/UPDATE/DELETE.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS post_count INTEGER NOT NULL DEFAULT 0;

-- Backfill from existing data
UPDATE profiles
SET post_count = (
  SELECT COUNT(*)
  FROM posts
  WHERE posts.creator_id = profiles.user_id
    AND posts.visibility         = 'public'
    AND posts.moderation_status  = 'approved'
    AND posts.deleted_at         IS NULL
);

-- Trigger function: maintain post_count on every post mutation
CREATE OR REPLACE FUNCTION fn_update_profile_post_count()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_old_counted BOOLEAN;
  v_new_counted BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_old_counted := (
      OLD.visibility        = 'public'   AND
      OLD.moderation_status = 'approved' AND
      OLD.deleted_at        IS NULL
    );
    IF v_old_counted THEN
      UPDATE profiles
      SET post_count = GREATEST(0, post_count - 1)
      WHERE user_id = OLD.creator_id;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_new_counted := (
      NEW.visibility        = 'public'   AND
      NEW.moderation_status = 'approved' AND
      NEW.deleted_at        IS NULL
    );
    IF v_new_counted THEN
      UPDATE profiles
      SET post_count = post_count + 1
      WHERE user_id = NEW.creator_id;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: compare before/after counted state
  v_old_counted := (
    OLD.visibility        = 'public'   AND
    OLD.moderation_status = 'approved' AND
    OLD.deleted_at        IS NULL
  );
  v_new_counted := (
    NEW.visibility        = 'public'   AND
    NEW.moderation_status = 'approved' AND
    NEW.deleted_at        IS NULL
  );

  IF v_old_counted AND NOT v_new_counted THEN
    UPDATE profiles
    SET post_count = GREATEST(0, post_count - 1)
    WHERE user_id = NEW.creator_id;
  ELSIF NOT v_old_counted AND v_new_counted THEN
    UPDATE profiles
    SET post_count = post_count + 1
    WHERE user_id = NEW.creator_id;
  END IF;

  RETURN NEW;
END;
$$;

-- Drop if exists to allow re-runs
DROP TRIGGER IF EXISTS trg_post_count_update ON posts;

CREATE TRIGGER trg_post_count_update
  AFTER INSERT OR UPDATE OR DELETE ON posts
  FOR EACH ROW
  EXECUTE FUNCTION fn_update_profile_post_count();
