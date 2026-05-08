-- Stream moderation actions log
-- Tracks kick, mute, unmute, assign_mod, revoke_mod actions by creators/admins.
-- The LiveKit client polls GET /api/streaming/sessions/:id/moderation-actions
-- (or uses Realtime) to enforce these server-side decisions.

CREATE TABLE stream_moderation_actions (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id     UUID        NOT NULL REFERENCES live_sessions (id) ON DELETE CASCADE,
  action         TEXT        NOT NULL CHECK (action IN ('kick', 'mute', 'unmute', 'assign_mod', 'revoke_mod')),
  target_user_id UUID        NOT NULL REFERENCES users (id),
  actor_id       UUID        NOT NULL REFERENCES users (id),
  reason         TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sma_session_target ON stream_moderation_actions (session_id, target_user_id);
CREATE INDEX idx_sma_session_created ON stream_moderation_actions (session_id, created_at DESC);
