-- Migration 031: Add new_message and payout_update notification types

-- ─── Extend the CHECK constraint on notification_preferences.type ─────────────
-- PostgreSQL requires dropping and re-adding CHECK constraints.

ALTER TABLE public.notification_preferences
  DROP CONSTRAINT IF EXISTS notification_preferences_type_check;

ALTER TABLE public.notification_preferences
  ADD CONSTRAINT notification_preferences_type_check
  CHECK (type IN (
    'new_subscriber', 'new_gift', 'new_tip', 'new_comment',
    'stream_live', 'event_reminder', 'promo',
    'new_message', 'payout_update'
  ));

-- ─── Templates for new types ──────────────────────────────────────────────────

INSERT INTO public.notification_templates (key, title_template, body_template) VALUES
  ('new_message',   'New message',     '{actor} sent you a message'),
  ('payout_update', 'Payout update',   'Your payout has been approved and is being processed')
ON CONFLICT (key) DO NOTHING;
