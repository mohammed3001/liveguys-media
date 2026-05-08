-- Migration 018: Events — paid/free events, capacity, registrations, link to live sessions

-- ─── events ───────────────────────────────────────────────────────────────────

CREATE TABLE public.events (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title            TEXT        NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  description      TEXT        CHECK (char_length(description) <= 2000),
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ CHECK (ends_at IS NULL OR ends_at > starts_at),
  is_paid          BOOLEAN     NOT NULL DEFAULT false,
  price_credits    INT         CHECK (price_credits > 0),
  capacity         INT         CHECK (capacity > 0),
  registered_count INT         NOT NULL DEFAULT 0 CHECK (registered_count >= 0),
  live_session_id  UUID        REFERENCES public.live_sessions(id),
  cover_image_url  TEXT,
  status           TEXT        NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'published', 'cancelled', 'ended')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT paid_event_requires_price CHECK (NOT is_paid OR price_credits IS NOT NULL)
);

CREATE INDEX idx_events_creator   ON public.events(creator_id, created_at DESC);
CREATE INDEX idx_events_published ON public.events(starts_at) WHERE status = 'published';

-- ─── event_registrations ──────────────────────────────────────────────────────
-- UNIQUE(event_id, user_id) is the hard idempotency guard against double-registration.

CREATE TABLE public.event_registrations (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       UUID        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id        UUID        NOT NULL REFERENCES public.users(id),
  amount_credits INT         NOT NULL DEFAULT 0 CHECK (amount_credits >= 0),
  platform_cut   INT         NOT NULL DEFAULT 0 CHECK (platform_cut >= 0),
  creator_cut    INT         NOT NULL DEFAULT 0 CHECK (creator_cut >= 0),
  status         TEXT        NOT NULL DEFAULT 'registered'
                 CHECK (status IN ('registered', 'cancelled', 'attended')),
  registered_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_reg_user    ON public.event_registrations(user_id, registered_at DESC);
CREATE INDEX idx_event_reg_event   ON public.event_registrations(event_id, registered_at DESC);

-- ─── Platform event fee config ────────────────────────────────────────────────

INSERT INTO public.app_config (key, value, description, category) VALUES
  ('platform.event_fee_pct', '20', 'Platform fee % on paid event registrations', 'payments')
ON CONFLICT (key) DO NOTHING;

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.events              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "events_public_read"   ON public.events FOR SELECT USING (status = 'published');
CREATE POLICY "events_creator_all"   ON public.events FOR ALL   USING (creator_id = auth.uid());
CREATE POLICY "regs_own_read"        ON public.event_registrations FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "regs_creator_read"    ON public.event_registrations FOR SELECT USING (
  event_id IN (SELECT id FROM public.events WHERE creator_id = auth.uid())
);

-- ─── register_event RPC ───────────────────────────────────────────────────────
-- Atomic registration for paid and free events.
-- Free: just inserts registration row and increments counter.
-- Paid: debit buyer, credit creator, insert registration, increment counter.
-- Idempotency: ON CONFLICT (event_id, user_id) DO NOTHING with NULL check.

CREATE OR REPLACE FUNCTION public.register_event(
  p_user_id          UUID,
  p_event_id         UUID,
  p_platform_fee_pct NUMERIC
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_event         RECORD;
  v_reg_id        UUID;
  v_creator_cut   INT;
  v_platform_cut  INT;
  v_creator_usd   NUMERIC;
  v_rows          INT;
BEGIN
  SELECT id, creator_id, is_paid, price_credits, capacity, registered_count, status
  INTO v_event
  FROM public.events WHERE id = p_event_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'EVENT_NOT_FOUND');
  END IF;
  IF v_event.status != 'published' THEN
    RETURN jsonb_build_object('status', 'EVENT_NOT_PUBLISHED');
  END IF;
  IF v_event.creator_id = p_user_id THEN
    RETURN jsonb_build_object('status', 'SELF_REGISTER');
  END IF;
  IF v_event.capacity IS NOT NULL AND v_event.registered_count >= v_event.capacity THEN
    RETURN jsonb_build_object('status', 'CAPACITY_FULL');
  END IF;

  -- Check for existing registration
  IF EXISTS (
    SELECT 1 FROM public.event_registrations
    WHERE event_id = p_event_id AND user_id = p_user_id AND status != 'cancelled'
  ) THEN
    RETURN jsonb_build_object('status', 'ALREADY_REGISTERED');
  END IF;

  IF v_event.is_paid THEN
    v_creator_cut := FLOOR(v_event.price_credits::NUMERIC * (100 - p_platform_fee_pct) / 100)::INT;
    v_platform_cut := v_event.price_credits - v_creator_cut;
    v_creator_usd  := v_creator_cut::NUMERIC / 100.0;

    -- Atomic debit
    UPDATE public.wallets
    SET balance_credits = balance_credits - v_event.price_credits, updated_at = now()
    WHERE user_id = p_user_id AND balance_credits >= v_event.price_credits;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE');
    END IF;

    -- Credit creator
    INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd)
    VALUES (v_event.creator_id, 0, v_creator_usd)
    ON CONFLICT (user_id) DO UPDATE
      SET balance_payable_usd = wallets.balance_payable_usd + v_creator_usd,
          updated_at          = now();

    -- Ledger entries
    INSERT INTO public.event_registrations
      (event_id, user_id, amount_credits, platform_cut, creator_cut)
    VALUES
      (p_event_id, p_user_id, v_event.price_credits, v_platform_cut, v_creator_cut)
    ON CONFLICT (event_id, user_id) DO NOTHING
    RETURNING id INTO v_reg_id;

    IF v_reg_id IS NULL THEN
      -- Race condition: already registered, refund debit
      UPDATE public.wallets
      SET balance_credits = balance_credits + v_event.price_credits, updated_at = now()
      WHERE user_id = p_user_id;
      RETURN jsonb_build_object('status', 'ALREADY_REGISTERED');
    END IF;

    PERFORM public._ledger_write(p_user_id,          'debit',  'credits',     v_event.price_credits, 'event', v_reg_id, 'Event registration');
    PERFORM public._ledger_write(v_event.creator_id, 'credit', 'payable_usd', v_creator_usd,         'event', v_reg_id, 'Event registration revenue');
  ELSE
    -- Free event
    v_creator_cut  := 0;
    v_platform_cut := 0;

    INSERT INTO public.event_registrations (event_id, user_id, amount_credits, platform_cut, creator_cut)
    VALUES (p_event_id, p_user_id, 0, 0, 0)
    ON CONFLICT (event_id, user_id) DO NOTHING
    RETURNING id INTO v_reg_id;

    IF v_reg_id IS NULL THEN
      RETURN jsonb_build_object('status', 'ALREADY_REGISTERED');
    END IF;
  END IF;

  UPDATE public.events
  SET registered_count = registered_count + 1, updated_at = now()
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'status',         'SUCCESS',
    'registrationId', v_reg_id,
    'isPaid',         v_event.is_paid,
    'priceCredits',   COALESCE(v_event.price_credits, 0),
    'creatorCut',     v_creator_cut,
    'platformCut',    v_platform_cut
  );
END;
$$;
