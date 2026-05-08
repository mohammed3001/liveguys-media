-- Migration 012: Live sessions — add missing columns + atomic viewer count

-- Add columns present in 012 design but missing from 004
ALTER TABLE public.live_sessions
  ADD COLUMN IF NOT EXISTS room_name TEXT,
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS private_threshold_credits INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS viewer_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Back-fill room_name from livekit_room_name where null
UPDATE public.live_sessions SET room_name = livekit_room_name WHERE room_name IS NULL;

CREATE INDEX IF NOT EXISTS idx_live_sessions_creator_created
  ON public.live_sessions(creator_id, created_at DESC);

-- ─── Atomic viewer count update ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_viewer_count(
  p_session_id UUID,
  p_delta      INT
) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE public.live_sessions
  SET
    viewer_count      = GREATEST(viewer_count + p_delta, 0),
    peak_viewer_count = GREATEST(peak_viewer_count, GREATEST(viewer_count + p_delta, 0)),
    updated_at        = now()
  WHERE id = p_session_id AND status = 'live';
$$;
