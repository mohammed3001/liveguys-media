-- Migration 011: Social graph DB functions + atomic view count
-- All counter mutations use GET DIAGNOSTICS to act only when rows are affected.

-- ─── Atomic view count ───────────────────────────────────────────────────────
-- Single SQL statement: the DB increments without a read-then-write race.

CREATE OR REPLACE FUNCTION public.increment_view_count(p_post_id UUID)
RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE public.posts SET view_count = view_count + 1 WHERE id = p_post_id;
$$;

-- ─── Atomic follow ────────────────────────────────────────────────────────────
-- Returns a status string so the service layer can decide what to do next.
-- Possible returns: FOLLOWED | ALREADY_FOLLOWING | SELF_FOLLOW | BLOCKED |
--                   USER_NOT_FOUND | USER_INACTIVE

CREATE OR REPLACE FUNCTION public.follow_user(p_follower UUID, p_followee UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_rows INT;
BEGIN
  IF p_follower = p_followee THEN
    RETURN 'SELF_FOLLOW';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks
    WHERE (blocker_id = p_follower AND blocked_id = p_followee)
       OR (blocker_id = p_followee AND blocked_id = p_follower)
  ) THEN
    RETURN 'BLOCKED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_followee) THEN
    RETURN 'USER_NOT_FOUND';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_followee AND is_active = true) THEN
    RETURN 'USER_INACTIVE';
  END IF;

  INSERT INTO public.follows (follower_id, followee_id)
  VALUES (p_follower, p_followee)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    UPDATE public.profiles
      SET following_count = following_count + 1 WHERE user_id = p_follower;
    UPDATE public.profiles
      SET follower_count  = follower_count  + 1 WHERE user_id = p_followee;
    RETURN 'FOLLOWED';
  END IF;

  RETURN 'ALREADY_FOLLOWING';
END;
$$;

-- ─── Atomic unfollow ──────────────────────────────────────────────────────────
-- Returns: UNFOLLOWED | NOT_FOLLOWING

CREATE OR REPLACE FUNCTION public.unfollow_user(p_follower UUID, p_followee UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_rows INT;
BEGIN
  DELETE FROM public.follows
  WHERE follower_id = p_follower AND followee_id = p_followee;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    UPDATE public.profiles
      SET following_count = GREATEST(following_count - 1, 0) WHERE user_id = p_follower;
    UPDATE public.profiles
      SET follower_count  = GREATEST(follower_count  - 1, 0) WHERE user_id = p_followee;
    RETURN 'UNFOLLOWED';
  END IF;

  RETURN 'NOT_FOLLOWING';
END;
$$;

-- ─── Index for following feed query ──────────────────────────────────────────
-- Covers: SELECT followee_id FROM follows WHERE follower_id = $1 ORDER BY created_at DESC

CREATE INDEX IF NOT EXISTS idx_follows_follower
  ON public.follows(follower_id, created_at DESC);
