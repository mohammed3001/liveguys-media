-- 004_streaming_schema.sql
-- LiveKit live sessions, viewers, and private rooms

CREATE TABLE public.live_sessions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id            UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  livekit_room_name     TEXT UNIQUE NOT NULL,
  livekit_room_sid      TEXT,
  title                 TEXT,
  thumbnail_url         TEXT,
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'live', 'ended', 'error')),
  visibility            TEXT NOT NULL DEFAULT 'public'
                        CHECK (visibility IN ('public', 'subscribers', 'private')),
  private_room_threshold INT NOT NULL DEFAULT 100,
  gift_total_credits    INT NOT NULL DEFAULT 0,
  peak_viewer_count     INT NOT NULL DEFAULT 0,
  total_viewer_count    INT NOT NULL DEFAULT 0,
  stream_key            TEXT,
  ingest_url            TEXT,
  playback_url          TEXT,
  recording_url         TEXT,
  started_at            TIMESTAMPTZ,
  ended_at              TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.live_viewers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  user_id       UUID REFERENCES public.users(id) ON DELETE SET NULL,
  fingerprint   TEXT,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at       TIMESTAMPTZ,
  is_anonymous  BOOLEAN NOT NULL DEFAULT false
);

-- private_room_access is defined in 013_gifts_private_rooms.sql

CREATE TABLE public.stream_gifts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   UUID NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  from_user    UUID NOT NULL REFERENCES public.users(id),
  to_creator   UUID NOT NULL REFERENCES public.users(id),
  gift_id      UUID NOT NULL REFERENCES public.gifts_catalog(id),
  quantity     INT NOT NULL DEFAULT 1,
  credit_total INT NOT NULL,
  multiplier   NUMERIC(4,2) NOT NULL DEFAULT 1.0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.stream_chat (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message    TEXT NOT NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX idx_live_sessions_creator ON public.live_sessions(creator_id);
CREATE INDEX idx_live_sessions_status  ON public.live_sessions(status) WHERE status = 'live';
CREATE INDEX idx_live_viewers_session  ON public.live_viewers(session_id);
CREATE INDEX idx_stream_gifts_session  ON public.stream_gifts(session_id);
CREATE INDEX idx_stream_chat_session   ON public.stream_chat(session_id, created_at DESC);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stream_chat   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stream_gifts  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "live_sessions_public_read" ON public.live_sessions
  FOR SELECT USING (visibility = 'public' AND status = 'live');

CREATE POLICY "live_sessions_own_write" ON public.live_sessions
  FOR ALL USING (creator_id = auth.uid());

CREATE POLICY "stream_chat_read" ON public.stream_chat
  FOR SELECT USING (deleted_at IS NULL);

CREATE POLICY "stream_chat_own_insert" ON public.stream_chat
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "stream_gifts_read" ON public.stream_gifts
  FOR SELECT USING (true);

CREATE POLICY "stream_gifts_own_insert" ON public.stream_gifts
  FOR INSERT WITH CHECK (from_user = auth.uid());
