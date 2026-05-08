-- Migration 014: Live chat messages

CREATE TABLE public.live_chat_messages (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  UUID        NOT NULL REFERENCES public.live_sessions(id),
  user_id     UUID        NOT NULL REFERENCES public.users(id),
  message     TEXT        NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  is_hidden   BOOLEAN     NOT NULL DEFAULT false,
  hidden_by   UUID        REFERENCES public.users(id),
  hidden_at   TIMESTAMPTZ,
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Primary access pattern: fetch recent messages for a session, newest first,
-- excluding hidden messages.
CREATE INDEX idx_live_chat_session
  ON public.live_chat_messages(session_id, sent_at DESC)
  WHERE is_hidden = false;

-- Admin pattern: search by user across all sessions
CREATE INDEX idx_live_chat_user
  ON public.live_chat_messages(user_id, sent_at DESC);
