-- Migration 020: Push notifications — device tokens, queue, preferences, templates

-- ─── device_tokens ────────────────────────────────────────────────────────────

CREATE TABLE public.device_tokens (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token        TEXT        NOT NULL CHECK (char_length(token) > 0),
  platform     TEXT        NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  is_active    BOOLEAN     NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, token)
);

CREATE INDEX idx_device_tokens_user   ON public.device_tokens(user_id) WHERE is_active = true;

-- ─── notification_preferences ─────────────────────────────────────────────────

CREATE TABLE public.notification_preferences (
  id         UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID    NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type       TEXT    NOT NULL CHECK (type IN (
    'new_subscriber', 'new_gift', 'new_tip', 'new_comment',
    'stream_live', 'event_reminder', 'promo'
  )),
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (user_id, type)
);

CREATE INDEX idx_notif_prefs_user ON public.notification_preferences(user_id);

-- ─── notification_templates ───────────────────────────────────────────────────
-- Editable by admin via the dashboard. {variable} placeholders replaced at send time.

CREATE TABLE public.notification_templates (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  key            TEXT        NOT NULL UNIQUE,
  title_template TEXT        NOT NULL,
  body_template  TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.notification_templates (key, title_template, body_template) VALUES
  ('new_subscriber',  'New subscriber!',                '{actor} just subscribed to you'),
  ('new_gift',        'You received a gift!',            '{actor} sent you a {gift_name}'),
  ('new_tip',         'You received a tip!',             '{actor} tipped you {amount} credits'),
  ('new_comment',     'New comment',                     '{actor} commented on your post'),
  ('stream_live',     '{creator} is live!',              '{creator} just started a live stream'),
  ('event_reminder',  'Event starting soon',             '{event_title} starts in {minutes} minutes'),
  ('promo',           '{title}',                         '{body}')
ON CONFLICT (key) DO NOTHING;

-- ─── notification_queue ───────────────────────────────────────────────────────

CREATE TABLE public.notification_queue (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type          TEXT        NOT NULL,
  title         TEXT        NOT NULL,
  body          TEXT        NOT NULL,
  data          JSONB       NOT NULL DEFAULT '{}',
  status        TEXT        NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  scheduled_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at       TIMESTAMPTZ,
  error_message TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notif_queue_pending ON public.notification_queue(scheduled_at)
  WHERE status = 'pending';
CREATE INDEX idx_notif_queue_user    ON public.notification_queue(user_id, created_at DESC);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.device_tokens             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_queue        ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tokens_own_all"    ON public.device_tokens            FOR ALL    USING (user_id = auth.uid());
CREATE POLICY "prefs_own_all"     ON public.notification_preferences FOR ALL    USING (user_id = auth.uid());
CREATE POLICY "templates_read"    ON public.notification_templates   FOR SELECT USING (true);
CREATE POLICY "queue_own_read"    ON public.notification_queue       FOR SELECT USING (user_id = auth.uid());
