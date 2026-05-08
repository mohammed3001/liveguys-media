-- =============================================================================
-- seed.sql — Local development seed data
-- Applied automatically by: supabase db reset
-- Passwords: Dev12345!  (all three users)
-- =============================================================================

-- ─── Fixed UUIDs for reproducibility ─────────────────────────────────────────

DO $$
DECLARE
  admin_id   CONSTANT UUID := '10000000-0000-0000-0000-000000000001';
  viewer_id  CONSTANT UUID := '10000000-0000-0000-0000-000000000002';
  creator_id CONSTANT UUID := '10000000-0000-0000-0000-000000000003';
  workflow_id CONSTANT UUID := '20000000-0000-0000-0000-000000000001';

BEGIN

-- =============================================================================
-- 1. Auth users (GoTrue)
-- =============================================================================

INSERT INTO auth.users (
  id, instance_id, aud, role,
  email, encrypted_password,
  email_confirmed_at, last_sign_in_at,
  raw_app_meta_data, raw_user_meta_data,
  is_super_admin, created_at, updated_at,
  confirmation_token, recovery_token,
  email_change_token_new, email_change,
  is_sso_user
) VALUES
  (
    admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'admin@liveguys.dev', crypt('Dev12345!', gen_salt('bf', 10)),
    now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    false, now(), now(),
    '', '', '', '', false
  ),
  (
    viewer_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'viewer@liveguys.dev', crypt('Dev12345!', gen_salt('bf', 10)),
    now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    false, now(), now(),
    '', '', '', '', false
  ),
  (
    creator_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'creator@liveguys.dev', crypt('Dev12345!', gen_salt('bf', 10)),
    now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    false, now(), now(),
    '', '', '', '', false
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
  id, user_id, provider_id, identity_data, provider,
  last_sign_in_at, created_at, updated_at
) VALUES
  (
    admin_id, admin_id, admin_id::text,
    jsonb_build_object('sub', admin_id::text, 'email', 'admin@liveguys.dev'),
    'email', now(), now(), now()
  ),
  (
    viewer_id, viewer_id, viewer_id::text,
    jsonb_build_object('sub', viewer_id::text, 'email', 'viewer@liveguys.dev'),
    'email', now(), now(), now()
  ),
  (
    creator_id, creator_id, creator_id::text,
    jsonb_build_object('sub', creator_id::text, 'email', 'creator@liveguys.dev'),
    'email', now(), now(), now()
  )
ON CONFLICT (provider, provider_id) DO NOTHING;

-- =============================================================================
-- 2. Public users
-- =============================================================================

INSERT INTO public.users (id, email, role, kyc_status, is_active, country_code, created_at, updated_at)
VALUES
  (admin_id,   'admin@liveguys.dev',   'admin',   'approved', true, 'IQ', now(), now()),
  (viewer_id,  'viewer@liveguys.dev',  'viewer',  'none',     true, 'IQ', now(), now()),
  (creator_id, 'creator@liveguys.dev', 'creator', 'approved', true, 'IQ', now(), now())
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- 3. Profiles
-- =============================================================================

INSERT INTO public.profiles (user_id, display_name, username, bio, is_creator, is_verified, updated_at)
VALUES
  (admin_id,   'Admin',         'admin',          'Platform administrator',                          false, true,  now()),
  (viewer_id,  'Test Viewer',   'testviewer',     'Just here to watch great content.',               false, false, now()),
  (creator_id, 'Test Creator',  'testcreator',    'Live streaming and exclusive content creator.',   true,  true,  now())
ON CONFLICT (user_id) DO NOTHING;

-- =============================================================================
-- 4. Wallets
-- =============================================================================

INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd, locked_balance, updated_at)
VALUES
  (admin_id,   0,      0,     0, now()),
  (viewer_id,  5000,   0,     0, now()),
  (creator_id, 1200,   87.50, 0, now())
ON CONFLICT (user_id) DO NOTHING;

-- =============================================================================
-- 5. Creator settings
-- =============================================================================

INSERT INTO public.creator_settings (
  user_id, subscription_price_usd, private_room_threshold,
  adult_content_enabled, updated_at
)
VALUES
  (creator_id, 9.99, 150, false, now())
ON CONFLICT (user_id) DO NOTHING;

-- =============================================================================
-- 6. Creator eligibility (creator has KYC approved → all flags on)
-- =============================================================================

INSERT INTO public.creator_eligibility (
  user_id, can_monetize, can_stream, can_adult_content, can_payout, updated_at
)
VALUES
  (creator_id, true, true, false, true, now())
ON CONFLICT (user_id) DO NOTHING;

-- =============================================================================
-- 7. KYC workflow
-- =============================================================================

INSERT INTO public.kyc_workflows (
  id, name, country_codes, account_types, required_docs,
  requires_selfie, requires_liveness, min_age, is_active,
  created_at, updated_at
)
VALUES
  (
    workflow_id,
    'Global Creator KYC',
    '{}',         -- empty = applies to all countries
    '{"creator"}',
    '{"national_id","passport"}',
    true, true, 18, true,
    now(), now()
  )
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- 8. KYC submission for creator (approved)
-- =============================================================================

INSERT INTO public.kyc_submissions (
  user_id, workflow_id, status,
  face_match_score, liveness_score, retry_count,
  submitted_at, reviewed_at
)
VALUES
  (creator_id, workflow_id, 'approved', 0.9750, 0.9900, 0, now() - interval '2 days', now() - interval '1 day')
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 9. Payment gateways (all 10)
-- =============================================================================

INSERT INTO public.payment_gateways (
  code, name, type, is_active, priority,
  supported_countries, supported_currencies, supported_operations,
  fees
) VALUES
  -- Iraqi local gateways
  ('aps',        'APS (Asia Pay Solutions)',  'local_iraqi', true,  10,
   '{"IQ"}', '{"IQD","USD"}', '{"top_up","payout"}',
   '{"percentage": 1.5, "fixed": 0, "currency": "USD", "min": 0, "max": 0}'),

  ('switch',     'Switch',                    'local_iraqi', true,  20,
   '{"IQ"}', '{"IQD","USD"}', '{"top_up","payout"}',
   '{"percentage": 1.5, "fixed": 0, "currency": "USD", "min": 0, "max": 0}'),

  ('amwal',      'Amwal',                     'local_iraqi', false, 30,
   '{"IQ"}', '{"IQD"}',       '{"top_up"}',
   '{"percentage": 2.0, "fixed": 0, "currency": "IQD", "min": 0, "max": 0}'),

  ('areeba',     'Areeba',                    'local_iraqi', false, 40,
   '{"IQ","LB"}', '{"USD"}',  '{"top_up","payout"}',
   '{"percentage": 1.8, "fixed": 0, "currency": "USD", "min": 0, "max": 0}'),

  ('yb_service', 'YB Service',                'local_iraqi', false, 50,
   '{"IQ"}', '{"IQD","USD"}', '{"top_up"}',
   '{"percentage": 1.5, "fixed": 0, "currency": "USD", "min": 0, "max": 0}'),

  ('tabadul',    'Tabadul',                   'local_iraqi', false, 60,
   '{"IQ"}', '{"IQD"}',       '{"top_up"}',
   '{"percentage": 2.0, "fixed": 0, "currency": "IQD", "min": 0, "max": 0}'),

  ('al_qaseh',   'Al-Qaseh',                  'local_iraqi', false, 70,
   '{"IQ"}', '{"IQD","USD"}', '{"top_up"}',
   '{"percentage": 1.5, "fixed": 0, "currency": "USD", "min": 0, "max": 0}'),

  -- Crypto gateways
  ('coinbase',   'Coinbase Commerce',         'crypto',      true,  80,
   '{}', '{"USDT","USDC","ETH","BTC"}', '{"top_up"}',
   '{"percentage": 1.0, "fixed": 0, "currency": "USD", "min": 10, "max": 10000}'),

  ('cryptomus',  'Cryptomus',                 'crypto',      true,  90,
   '{}', '{"USDT","TRX","BNB","ETH"}',  '{"top_up"}',
   '{"percentage": 0.5, "fixed": 0, "currency": "USD", "min": 5, "max": 5000}'),

  ('heleket',    'Heleket',                   'crypto',      false, 95,
   '{}', '{"USDT","BTC"}',              '{"top_up","payout"}',
   '{"percentage": 0.5, "fixed": 0, "currency": "USD", "min": 5, "max": 0}')

ON CONFLICT (code) DO UPDATE SET
  is_active  = EXCLUDED.is_active,
  priority   = EXCLUDED.priority,
  updated_at = now();

-- =============================================================================
-- 10. Payment routing rules
-- =============================================================================

INSERT INTO public.payment_routing_rules (
  priority, name, is_active, conditions, gateway_code, fallback_gateway_codes
) VALUES
  (
    10, 'Iraq — IQD top-up', true,
    '{"country": "IQ", "currency": "IQD"}',
    'aps', '{"switch"}'
  ),
  (
    20, 'Iraq — USD top-up', true,
    '{"country": "IQ", "currency": "USD"}',
    'aps', '{"switch","coinbase"}'
  ),
  (
    90, 'Global — crypto fallback', true,
    '{}',
    'cryptomus', '{"coinbase"}'
  )
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 11. Trigger operational_state backfill (safe to re-run)
-- =============================================================================

UPDATE public.users
SET operational_state = public.compute_operational_state(is_active, is_frozen, kyc_status, role)
WHERE id IN (admin_id, viewer_id, creator_id);

-- =============================================================================
-- 12. Seed posts (public, approved — visible in web feed)
-- =============================================================================

INSERT INTO public.posts (
  id, creator_id, type, visibility, caption,
  moderation_status, view_count, like_count, comment_count,
  published_at, created_at
) VALUES
  (
    '30000000-0000-0000-0000-000000000001',
    creator_id,
    'text',
    'public',
    'Welcome to liveguys! 🎉 This is my first post on the platform. Excited to start sharing content with everyone here.',
    'approved',
    142, 38, 7,
    now() - interval '2 hours',
    now() - interval '2 hours'
  ),
  (
    '30000000-0000-0000-0000-000000000002',
    creator_id,
    'text',
    'public',
    'Going live tonight at 9 PM! Don''t miss it — we''ll be doing a Q&A session and giving away some exclusive content.',
    'approved',
    89, 24, 3,
    now() - interval '5 hours',
    now() - interval '5 hours'
  ),
  (
    '30000000-0000-0000-0000-000000000003',
    creator_id,
    'text',
    'public',
    'New exclusive content just dropped for subscribers! Check your feed for the full video.',
    'approved',
    310, 95, 18,
    now() - interval '1 day',
    now() - interval '1 day'
  )
ON CONFLICT (id) DO NOTHING;

END $$;
