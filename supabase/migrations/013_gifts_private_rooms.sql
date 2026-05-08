-- Migration 013: Gift catalog, gift transactions, private room access, atomic DB functions

-- ─── Gift catalog ─────────────────────────────────────────────────────────────

CREATE TABLE public.gift_catalog (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT        NOT NULL,
  slug                TEXT        UNIQUE NOT NULL,
  icon_url            TEXT,
  credits_cost        INT         NOT NULL CHECK (credits_cost > 0),
  creator_credit_pct  NUMERIC(5,2) NOT NULL DEFAULT 80.00
                        CHECK (creator_credit_pct BETWEEN 0 AND 100),
  is_active           BOOLEAN     NOT NULL DEFAULT true,
  sort_order          INT         NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed: default gift tiers
INSERT INTO public.gift_catalog (name, slug, icon_url, credits_cost, creator_credit_pct, sort_order) VALUES
  ('Rose',       'rose',       NULL, 10,   80.00, 1),
  ('Heart',      'heart',      NULL, 50,   80.00, 2),
  ('Diamond',    'diamond',    NULL, 200,  80.00, 3),
  ('Crown',      'crown',      NULL, 500,  80.00, 4),
  ('Rocket',     'rocket',     NULL, 1000, 80.00, 5),
  ('Super Star', 'super-star', NULL, 5000, 80.00, 6);

-- ─── Gift transactions ────────────────────────────────────────────────────────

CREATE TABLE public.gift_transactions (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id            UUID        NOT NULL REFERENCES public.live_sessions(id),
  sender_id             UUID        NOT NULL REFERENCES public.users(id),
  creator_id            UUID        NOT NULL REFERENCES public.users(id),
  gift_id               UUID        NOT NULL REFERENCES public.gift_catalog(id),
  credits_spent         INT         NOT NULL CHECK (credits_spent > 0),
  creator_cut_credits   INT         NOT NULL CHECK (creator_cut_credits >= 0),
  platform_cut_credits  INT         NOT NULL CHECK (platform_cut_credits >= 0),
  sent_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_gift_tx_session  ON public.gift_transactions(session_id, sent_at DESC);
CREATE INDEX idx_gift_tx_sender   ON public.gift_transactions(sender_id, sent_at DESC);
CREATE INDEX idx_gift_tx_creator  ON public.gift_transactions(creator_id, sent_at DESC);

-- ─── Private room access ─────────────────────────────────────────────────────

CREATE TABLE public.private_room_access (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID        NOT NULL REFERENCES public.live_sessions(id),
  user_id             UUID        NOT NULL REFERENCES public.users(id),
  credits_contributed INT         NOT NULL DEFAULT 0 CHECK (credits_contributed >= 0),
  access_granted_at   TIMESTAMPTZ,
  access_expires_at   TIMESTAMPTZ,
  UNIQUE (session_id, user_id)
);

CREATE INDEX idx_private_access_session ON public.private_room_access(session_id);

-- ─── send_gift (atomic) ───────────────────────────────────────────────────────
-- Returns JSONB:
--   SUCCESS          → { status, transactionId, creditsSpent, creatorCutCredits, platformCutCredits }
--   GIFT_NOT_FOUND   → { status }
--   GIFT_INACTIVE    → { status }
--   SESSION_NOT_LIVE → { status }
--   SELF_GIFT        → { status }
--   INSUFFICIENT_BALANCE → { status }
--
-- Everything inside one DB transaction: debit sender, credit creator, insert
-- gift_tx, upsert contribution, update session aggregate.
-- Creator earns floor(credits_cost * creator_credit_pct / 100) credits.
-- Wallet balance_payable_usd credited at rate: 1 credit = $0.01 USD.

CREATE OR REPLACE FUNCTION public.send_gift(
  p_sender_id  UUID,
  p_creator_id UUID,
  p_session_id UUID,
  p_gift_id    UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_gift         RECORD;
  v_session_stat TEXT;
  v_creator_cut  INT;
  v_platform_cut INT;
  v_rows         INT;
  v_tx_id        UUID;
BEGIN
  IF p_sender_id = p_creator_id THEN
    RETURN jsonb_build_object('status', 'SELF_GIFT');
  END IF;

  SELECT status INTO v_session_stat
  FROM public.live_sessions WHERE id = p_session_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'SESSION_NOT_FOUND');
  END IF;

  IF v_session_stat != 'live' THEN
    RETURN jsonb_build_object('status', 'SESSION_NOT_LIVE');
  END IF;

  SELECT credits_cost, creator_credit_pct, is_active
  INTO v_gift
  FROM public.gift_catalog WHERE id = p_gift_id FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'GIFT_NOT_FOUND');
  END IF;

  IF NOT v_gift.is_active THEN
    RETURN jsonb_build_object('status', 'GIFT_INACTIVE');
  END IF;

  -- Atomic debit: succeeds only when balance is sufficient
  UPDATE public.wallets
  SET balance_credits = balance_credits - v_gift.credits_cost,
      updated_at      = now()
  WHERE user_id = p_sender_id
    AND balance_credits >= v_gift.credits_cost;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN jsonb_build_object('status', 'INSUFFICIENT_BALANCE');
  END IF;

  v_creator_cut  := FLOOR(v_gift.credits_cost * v_gift.creator_credit_pct / 100.0)::INT;
  v_platform_cut := v_gift.credits_cost - v_creator_cut;

  -- Credit creator payable balance (100 credits = $1.00)
  UPDATE public.wallets
  SET balance_payable_usd = balance_payable_usd + (v_creator_cut / 100.0),
      updated_at          = now()
  WHERE user_id = p_creator_id;

  INSERT INTO public.gift_transactions
    (session_id, sender_id, creator_id, gift_id,
     credits_spent, creator_cut_credits, platform_cut_credits)
  VALUES
    (p_session_id, p_sender_id, p_creator_id, p_gift_id,
     v_gift.credits_cost, v_creator_cut, v_platform_cut)
  RETURNING id INTO v_tx_id;

  -- Track contribution toward private room threshold (upsert)
  INSERT INTO public.private_room_access (session_id, user_id, credits_contributed)
  VALUES (p_session_id, p_sender_id, v_gift.credits_cost)
  ON CONFLICT (session_id, user_id) DO UPDATE
    SET credits_contributed =
          private_room_access.credits_contributed + EXCLUDED.credits_contributed;

  -- Update session aggregate
  UPDATE public.live_sessions
  SET total_gifts_credits = total_gifts_credits + v_gift.credits_cost,
      updated_at          = now()
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'status',              'SUCCESS',
    'transactionId',       v_tx_id,
    'creditsSpent',        v_gift.credits_cost,
    'creatorCutCredits',   v_creator_cut,
    'platformCutCredits',  v_platform_cut
  );
END;
$$;

-- ─── check_and_grant_private_access ──────────────────────────────────────────
-- Returns: ACCESS_GRANTED | ACCESS_ALREADY_GRANTED | INSUFFICIENT_CONTRIBUTIONS
--        | SESSION_NOT_FOUND | SESSION_NOT_LIVE | NOT_PRIVATE

CREATE OR REPLACE FUNCTION public.check_and_grant_private_access(
  p_session_id UUID,
  p_user_id    UUID
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_session RECORD;
  v_access  RECORD;
BEGIN
  SELECT is_private, private_threshold_credits, status
  INTO v_session
  FROM public.live_sessions WHERE id = p_session_id;

  IF NOT FOUND THEN RETURN 'SESSION_NOT_FOUND'; END IF;
  IF v_session.status != 'live' THEN RETURN 'SESSION_NOT_LIVE'; END IF;
  IF NOT v_session.is_private THEN RETURN 'NOT_PRIVATE'; END IF;

  SELECT credits_contributed, access_granted_at, access_expires_at
  INTO v_access
  FROM public.private_room_access
  WHERE session_id = p_session_id AND user_id = p_user_id;

  -- Already has valid unexpired access
  IF FOUND
     AND v_access.access_granted_at IS NOT NULL
     AND (v_access.access_expires_at IS NULL OR v_access.access_expires_at > now())
  THEN
    RETURN 'ACCESS_ALREADY_GRANTED';
  END IF;

  -- Check threshold
  IF NOT FOUND OR v_access.credits_contributed < v_session.private_threshold_credits THEN
    RETURN 'INSUFFICIENT_CONTRIBUTIONS';
  END IF;

  -- Grant 2-hour access
  UPDATE public.private_room_access
  SET access_granted_at = now(),
      access_expires_at = now() + INTERVAL '2 hours'
  WHERE session_id = p_session_id AND user_id = p_user_id;

  RETURN 'ACCESS_GRANTED';
END;
$$;
