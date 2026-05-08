-- Direct Messaging schema
-- Each conversation is a 1-to-1 thread. The participants table enforces
-- membership and tracks per-user read state.

-- ── conversations ─────────────────────────────────────────────────────────────

CREATE TABLE conversations (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_at      TIMESTAMPTZ,
  last_message_preview TEXT                                  -- truncated for inbox display
);

CREATE INDEX idx_conversations_last_message_at ON conversations (last_message_at DESC NULLS LAST);

-- ── conversation_participants ─────────────────────────────────────────────────

CREATE TABLE conversation_participants (
  conversation_id UUID        NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id         UUID        NOT NULL REFERENCES users (id)         ON DELETE CASCADE,
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_read_at    TIMESTAMPTZ,                          -- used to compute unread count
  is_muted        BOOLEAN     NOT NULL DEFAULT false,
  is_blocked      BOOLEAN     NOT NULL DEFAULT false,   -- soft block within this thread
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX idx_cp_user_id ON conversation_participants (user_id);

-- ── messages ──────────────────────────────────────────────────────────────────

CREATE TABLE messages (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID        NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id       UUID        NOT NULL REFERENCES users (id),
  content_type    TEXT        NOT NULL CHECK (content_type IN ('text', 'image', 'audio', 'video')),
  body            TEXT,                                 -- null for pure-media messages
  media_asset_id  UUID        REFERENCES media_assets (id) ON DELETE SET NULL,
  is_deleted      BOOLEAN     NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_messages_conversation_created ON messages (conversation_id, created_at DESC);
CREATE INDEX idx_messages_sender               ON messages (sender_id);

-- ── message_status ────────────────────────────────────────────────────────────
-- Tracks per-recipient delivery/read state without storing one row per message
-- in the messages table itself.

CREATE TABLE message_status (
  message_id    UUID        NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  recipient_id  UUID        NOT NULL REFERENCES users (id)    ON DELETE CASCADE,
  delivered_at  TIMESTAMPTZ,
  read_at       TIMESTAMPTZ,
  PRIMARY KEY (message_id, recipient_id)
);

-- ── updated_at trigger on conversations ──────────────────────────────────────

CREATE OR REPLACE FUNCTION update_conversation_on_message()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE conversations
  SET
    last_message_at      = NEW.created_at,
    last_message_preview = LEFT(COALESCE(NEW.body, '[media]'), 100),
    updated_at           = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_update_conversation_on_message
AFTER INSERT ON messages
FOR EACH ROW EXECUTE FUNCTION update_conversation_on_message();

-- ── RLS policies ─────────────────────────────────────────────────────────────

ALTER TABLE conversations            ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_status           ENABLE ROW LEVEL SECURITY;

-- Users can only see conversations they participate in
CREATE POLICY conversations_participant ON conversations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM conversation_participants cp
      WHERE cp.conversation_id = id AND cp.user_id = auth.uid()
    )
  );

-- Users can only see their own participation rows
CREATE POLICY cp_own_rows ON conversation_participants
  FOR ALL USING (user_id = auth.uid());

-- Users can read messages in their conversations
CREATE POLICY messages_participant ON messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM conversation_participants cp
      WHERE cp.conversation_id = messages.conversation_id AND cp.user_id = auth.uid()
    )
  );

-- Only the sender can insert
CREATE POLICY messages_insert ON messages
  FOR INSERT WITH CHECK (sender_id = auth.uid());

-- Only soft-delete by the sender
CREATE POLICY messages_soft_delete ON messages
  FOR UPDATE USING (sender_id = auth.uid());

-- message_status readable only by the recipient
CREATE POLICY ms_own_rows ON message_status
  FOR ALL USING (recipient_id = auth.uid());

-- ── helper: find or create a 1-to-1 conversation ─────────────────────────────

CREATE OR REPLACE FUNCTION find_or_create_conversation(p_user_a UUID, p_user_b UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_conv_id UUID;
BEGIN
  -- Find existing 1-to-1 conversation between the two users
  SELECT cp1.conversation_id INTO v_conv_id
  FROM conversation_participants cp1
  JOIN conversation_participants cp2
    ON  cp1.conversation_id = cp2.conversation_id
    AND cp2.user_id = p_user_b
  WHERE cp1.user_id = p_user_a
  LIMIT 1;

  IF v_conv_id IS NOT NULL THEN
    RETURN v_conv_id;
  END IF;

  -- Create new conversation
  INSERT INTO conversations DEFAULT VALUES RETURNING id INTO v_conv_id;

  INSERT INTO conversation_participants (conversation_id, user_id)
  VALUES (v_conv_id, p_user_a), (v_conv_id, p_user_b);

  RETURN v_conv_id;
END;
$$;
