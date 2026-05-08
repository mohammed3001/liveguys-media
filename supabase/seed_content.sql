-- =============================================================================
-- SEED CONTENT: 10 Creators + 50 Posts + Comments + Likes + Follows + Wallets
-- Run via: npx supabase db reset  OR  paste into Supabase Studio SQL editor
-- =============================================================================

-- ─── 1. Creator auth users ────────────────────────────────────────────────────
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token
) VALUES
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator1@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator2@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator3@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator4@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator5@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator6@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator7@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator8@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator9@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, ''),
  ('20000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'creator10@liveguys.dev', crypt('Dev12345!', gen_salt('bf')),
   NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', false, '')
ON CONFLICT (id) DO NOTHING;

-- ─── 2. public.users rows ──────────────────────────────────────────────────────
INSERT INTO public.users (id, email, role, kyc_status, operational_state, created_at) VALUES
  ('20000000-0000-0000-0000-000000000001', 'creator1@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '30 days'),
  ('20000000-0000-0000-0000-000000000002', 'creator2@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '28 days'),
  ('20000000-0000-0000-0000-000000000003', 'creator3@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '25 days'),
  ('20000000-0000-0000-0000-000000000004', 'creator4@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '22 days'),
  ('20000000-0000-0000-0000-000000000005', 'creator5@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '20 days'),
  ('20000000-0000-0000-0000-000000000006', 'creator6@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '18 days'),
  ('20000000-0000-0000-0000-000000000007', 'creator7@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '15 days'),
  ('20000000-0000-0000-0000-000000000008', 'creator8@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '12 days'),
  ('20000000-0000-0000-0000-000000000009', 'creator9@liveguys.dev',  'creator', 'approved', 'active', NOW() - INTERVAL '10 days'),
  ('20000000-0000-0000-0000-000000000010', 'creator10@liveguys.dev', 'creator', 'approved', 'active', NOW() - INTERVAL '7 days')
ON CONFLICT (id) DO NOTHING;

-- ─── 3. Profiles ──────────────────────────────────────────────────────────────
INSERT INTO public.profiles (user_id, display_name, username, bio, is_creator, is_verified, follower_count, following_count, updated_at) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Alex Rivera',   'alexrivera',   'Lifestyle & travel content. Living the dream 🌍', true, true,  12400, 340, NOW()),
  ('20000000-0000-0000-0000-000000000002', 'Marco Santos',  'marcosantos',  'Fitness coach & nutrition tips 💪 DM for programs', true, true,  9800,  210, NOW()),
  ('20000000-0000-0000-0000-000000000003', 'Jake Winters',  'jakewinters',  'Gaming streams & tech reviews 🎮 Live every night', true, false, 7200,  180, NOW()),
  ('20000000-0000-0000-0000-000000000004', 'Carlos Reyes',  'carlosreyes',  'Chef & food content creator 🍳 New recipes daily', true, true,  15600, 120, NOW()),
  ('20000000-0000-0000-0000-000000000005', 'David Kim',     'davidkim',     'Music producer & beatmaker 🎵 Drops every Friday', true, false, 5400,  430, NOW()),
  ('20000000-0000-0000-0000-000000000006', 'Liam Torres',   'liamtorres',   'Sports & fitness motivation 🏋️ Train with me live', true, false, 6700,  290, NOW()),
  ('20000000-0000-0000-0000-000000000007', 'Noah Bennett',  'noahbennett',  'Comedy skits & vlogs 😂 New video every day', true, false, 8900,  160, NOW()),
  ('20000000-0000-0000-0000-000000000008', 'Ethan Cole',    'ethancole',    'Art & design tutorials 🎨 Commissions open', true, true,  4300,  520, NOW()),
  ('20000000-0000-0000-0000-000000000009', 'Ryan Park',     'ryanpark',     'Finance & crypto tips 📈 Not financial advice lol', true, false, 11200, 78,  NOW()),
  ('20000000-0000-0000-0000-000000000010', 'Tyler Brooks',  'tylerbrooks',  'Outdoor adventures & hiking 🏔️ Exploring everywhere', true, false, 3800,  670, NOW())
ON CONFLICT (user_id) DO UPDATE SET
  display_name   = EXCLUDED.display_name,
  username       = EXCLUDED.username,
  bio            = EXCLUDED.bio,
  is_creator     = EXCLUDED.is_creator,
  is_verified    = EXCLUDED.is_verified,
  follower_count = EXCLUDED.follower_count;

-- ─── 4. Creator settings + eligibility ───────────────────────────────────────
INSERT INTO public.creator_settings (user_id, subscription_price_usd, private_room_threshold, adult_content_enabled, updated_at)
SELECT id, (RANDOM() * 9 + 1)::NUMERIC(6,2), 50 + (RANDOM() * 200)::INT, false, NOW()
FROM public.users WHERE id LIKE '20000000-0000-0000-0000-0000000000%'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.creator_eligibility (user_id, can_monetize, can_stream, can_adult_content, can_payout, updated_at)
SELECT id, true, true, false, true, NOW()
FROM public.users WHERE id LIKE '20000000-0000-0000-0000-0000000000%'
ON CONFLICT (user_id) DO UPDATE SET can_monetize = true, can_stream = true, can_payout = true;

-- ─── 5. Wallets for creators ─────────────────────────────────────────────────
INSERT INTO public.wallets (user_id, balance_credits, balance_payable_usd, updated_at)
SELECT id,
  (RANDOM() * 50000 + 1000)::NUMERIC(14,4),
  (RANDOM() * 500 + 50)::NUMERIC(14,4),
  NOW()
FROM public.users WHERE id LIKE '20000000-0000-0000-0000-0000000000%'
ON CONFLICT (user_id) DO UPDATE SET
  balance_credits     = EXCLUDED.balance_credits,
  balance_payable_usd = EXCLUDED.balance_payable_usd;

-- ─── 6. Posts (50 posts, 5 per creator) ──────────────────────────────────────
INSERT INTO public.posts (
  id, creator_id, type, visibility, caption, hashtags,
  thumbnail_url, hls_url,
  like_count, comment_count, save_count, share_count, view_count,
  engagement_score, moderation_status, published_at, created_at
) VALUES
-- Creator 1 - Alex Rivera
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','video','public','Sunset hike in the mountains 🏔️ Nothing beats this view! #travel #hiking','{"travel","hiking","mountains"}','https://picsum.photos/seed/post1/400/700','https://test-streams.mux.dev/x36xhzz/url_0/index.m3u8',1240,87,203,45,18500,0.95,'approved',NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days'),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','video','public','Morning routine in Bali 🌅 Starting the day right','{"lifestyle","bali","morningroutine"}','https://picsum.photos/seed/post2/400/700',NULL,890,54,134,28,12300,0.88,'approved',NOW()-INTERVAL '5 days',NOW()-INTERVAL '5 days'),
('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','video','public','Solo travel tips that changed my life 🌍✈️','{"travel","solotravel","tips"}','https://picsum.photos/seed/post3/400/700',NULL,2100,143,445,112,34200,0.97,'approved',NOW()-INTERVAL '8 days',NOW()-INTERVAL '8 days'),
('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','video','public','Hidden gems in Southeast Asia 🏝️ Part 1','{"asia","travel","hidden"}','https://picsum.photos/seed/post4/400/700',NULL,670,32,98,18,8900,0.78,'approved',NOW()-INTERVAL '12 days',NOW()-INTERVAL '12 days'),
('30000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001','video','public','Packing for a 6-month trip with just a backpack 🎒','{"travel","packing","minimalist"}','https://picsum.photos/seed/post5/400/700',NULL,1560,98,287,67,21400,0.92,'approved',NOW()-INTERVAL '15 days',NOW()-INTERVAL '15 days'),
-- Creator 2 - Marco Santos
('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000002','video','public','5 AM workout that will transform your body 💪🔥','{"fitness","workout","morning"}','https://picsum.photos/seed/post6/400/700','https://test-streams.mux.dev/x36xhzz/url_0/index.m3u8',3400,212,567,189,45600,0.99,'approved',NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day'),
('30000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000002','video','public','What I eat in a day to stay shredded 🥗','{"nutrition","fitness","diet"}','https://picsum.photos/seed/post7/400/700',NULL,2890,178,489,145,38900,0.96,'approved',NOW()-INTERVAL '3 days',NOW()-INTERVAL '3 days'),
('30000000-0000-0000-0000-000000000008','20000000-0000-0000-0000-000000000002','video','public','Home gym setup for under $500 💰','{"gym","homegym","fitness"}','https://picsum.photos/seed/post8/400/700',NULL,1230,89,234,78,17600,0.89,'approved',NOW()-INTERVAL '6 days',NOW()-INTERVAL '6 days'),
('30000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000002','video','public','Leg day routine that actually works 🦵','{"legday","fitness","training"}','https://picsum.photos/seed/post9/400/700',NULL,980,67,189,34,14300,0.85,'approved',NOW()-INTERVAL '10 days',NOW()-INTERVAL '10 days'),
('30000000-0000-0000-0000-000000000010','20000000-0000-0000-0000-000000000002','video','public','Protein shake recipes for muscle gain 🥤','{"protein","nutrition","gains"}','https://picsum.photos/seed/post10/400/700',NULL,760,45,134,23,11200,0.81,'approved',NOW()-INTERVAL '14 days',NOW()-INTERVAL '14 days'),
-- Creator 3 - Jake Winters
('30000000-0000-0000-0000-000000000011','20000000-0000-0000-0000-000000000003','video','public','Gaming setup tour 2026 🎮 Full breakdown','{"gaming","setup","pcgaming"}','https://picsum.photos/seed/post11/400/700',NULL,4500,298,678,234,67800,0.99,'approved',NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day'),
('30000000-0000-0000-0000-000000000012','20000000-0000-0000-0000-000000000003','video','public','Top 10 games releasing this month 🕹️','{"gaming","games","topten"}','https://picsum.photos/seed/post12/400/700',NULL,2100,145,345,123,32400,0.94,'approved',NOW()-INTERVAL '4 days',NOW()-INTERVAL '4 days'),
('30000000-0000-0000-0000-000000000013','20000000-0000-0000-0000-000000000003','video','public','New GPU benchmark test - worth it? 💻','{"tech","gpu","gaming"}','https://picsum.photos/seed/post13/400/700',NULL,1670,112,289,89,24500,0.91,'approved',NOW()-INTERVAL '7 days',NOW()-INTERVAL '7 days'),
('30000000-0000-0000-0000-000000000014','20000000-0000-0000-0000-000000000003','video','public','Streaming setup for beginners 📡','{"streaming","setup","beginner"}','https://picsum.photos/seed/post14/400/700',NULL,1340,98,234,67,19800,0.88,'approved',NOW()-INTERVAL '11 days',NOW()-INTERVAL '11 days'),
('30000000-0000-0000-0000-000000000015','20000000-0000-0000-0000-000000000003','video','public','Playing the most hyped game of 2026 🔥','{"gaming","hype","review"}','https://picsum.photos/seed/post15/400/700',NULL,890,56,145,34,13200,0.83,'approved',NOW()-INTERVAL '16 days',NOW()-INTERVAL '16 days'),
-- Creator 4 - Carlos Reyes
('30000000-0000-0000-0000-000000000016','20000000-0000-0000-0000-000000000004','video','public','Homemade pasta from scratch 🍝 Easy recipe!','{"food","cooking","pasta"}','https://picsum.photos/seed/post16/400/700',NULL,5600,345,890,278,78900,0.99,'approved',NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day'),
('30000000-0000-0000-0000-000000000017','20000000-0000-0000-0000-000000000004','video','public','Street food tour in Mexico City 🌮','{"streetfood","mexico","foodtour"}','https://picsum.photos/seed/post17/400/700',NULL,4300,289,678,198,65400,0.98,'approved',NOW()-INTERVAL '3 days',NOW()-INTERVAL '3 days'),
('30000000-0000-0000-0000-000000000018','20000000-0000-0000-0000-000000000004','video','public','5-ingredient meals for the week 🥘','{"mealprep","quickrecipes","cooking"}','https://picsum.photos/seed/post18/400/700',NULL,2890,198,456,134,43200,0.96,'approved',NOW()-INTERVAL '6 days',NOW()-INTERVAL '6 days'),
('30000000-0000-0000-0000-000000000019','20000000-0000-0000-0000-000000000004','video','public','Restaurant-style steak at home 🥩','{"steak","cooking","restaurant"}','https://picsum.photos/seed/post19/400/700',NULL,3200,234,567,167,48900,0.97,'approved',NOW()-INTERVAL '9 days',NOW()-INTERVAL '9 days'),
('30000000-0000-0000-0000-000000000020','20000000-0000-0000-0000-000000000004','video','public','Dessert recipes for beginners 🍰','{"dessert","baking","sweet"}','https://picsum.photos/seed/post20/400/700',NULL,1900,134,345,89,28700,0.93,'approved',NOW()-INTERVAL '13 days',NOW()-INTERVAL '13 days'),
-- Creator 5 - David Kim
('30000000-0000-0000-0000-000000000021','20000000-0000-0000-0000-000000000005','video','public','New beat drop 🎵 What do you think?','{"music","producer","beat"}','https://picsum.photos/seed/post21/400/700','https://test-streams.mux.dev/x36xhzz/url_0/index.m3u8',1800,123,289,89,27600,0.93,'approved',NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days'),
('30000000-0000-0000-0000-000000000022','20000000-0000-0000-0000-000000000005','video','public','How I make beats from scratch 🎹','{"beatmaking","tutorial","music"}','https://picsum.photos/seed/post22/400/700',NULL,1230,89,212,56,18900,0.89,'approved',NOW()-INTERVAL '5 days',NOW()-INTERVAL '5 days'),
('30000000-0000-0000-0000-000000000023','20000000-0000-0000-0000-000000000005','video','public','Studio session vlog 🎤 Real footage','{"music","studio","vlog"}','https://picsum.photos/seed/post23/400/700',NULL,890,67,156,34,13400,0.84,'approved',NOW()-INTERVAL '8 days',NOW()-INTERVAL '8 days'),
('30000000-0000-0000-0000-000000000024','20000000-0000-0000-0000-000000000005','video','public','Top 5 plugins every producer needs 🔊','{"music","plugins","production"}','https://picsum.photos/seed/post24/400/700',NULL,1560,112,278,78,23400,0.91,'approved',NOW()-INTERVAL '12 days',NOW()-INTERVAL '12 days'),
('30000000-0000-0000-0000-000000000025','20000000-0000-0000-0000-000000000005','video','public','Mixing tips that changed my sound 🎚️','{"mixing","music","tips"}','https://picsum.photos/seed/post25/400/700',NULL,780,45,134,28,11800,0.82,'approved',NOW()-INTERVAL '16 days',NOW()-INTERVAL '16 days'),
-- Creator 6 - Liam Torres
('30000000-0000-0000-0000-000000000026','20000000-0000-0000-0000-000000000006','video','public','Full body HIIT - no equipment needed 🔥','{"hiit","fitness","workout"}','https://picsum.photos/seed/post26/400/700','https://test-streams.mux.dev/x36xhzz/url_0/index.m3u8',2100,145,345,112,31200,0.94,'approved',NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days'),
('30000000-0000-0000-0000-000000000027','20000000-0000-0000-0000-000000000006','video','public','My sports career journey 🏈','{"sports","motivation","journey"}','https://picsum.photos/seed/post27/400/700',NULL,1450,98,234,67,21800,0.90,'approved',NOW()-INTERVAL '4 days',NOW()-INTERVAL '4 days'),
('30000000-0000-0000-0000-000000000028','20000000-0000-0000-0000-000000000006','video','public','Best pre-workout supplements 2026 💊','{"preworkout","supplements","fitness"}','https://picsum.photos/seed/post28/400/700',NULL,980,67,178,45,14700,0.86,'approved',NOW()-INTERVAL '7 days',NOW()-INTERVAL '7 days'),
('30000000-0000-0000-0000-000000000029','20000000-0000-0000-0000-000000000006','video','public','Speed training drills for athletes ⚡','{"speed","training","athlete"}','https://picsum.photos/seed/post29/400/700',NULL,760,45,134,28,11400,0.82,'approved',NOW()-INTERVAL '11 days',NOW()-INTERVAL '11 days'),
('30000000-0000-0000-0000-000000000030','20000000-0000-0000-0000-000000000006','video','public','Recovery routine after intense workouts 🧘','{"recovery","fitness","health"}','https://picsum.photos/seed/post30/400/700',NULL,1200,89,212,56,17900,0.88,'approved',NOW()-INTERVAL '15 days',NOW()-INTERVAL '15 days'),
-- Creator 7 - Noah Bennett
('30000000-0000-0000-0000-000000000031','20000000-0000-0000-0000-000000000007','video','public','POV: You work from home 😂 Too relatable','{"comedy","wfh","relatable"}','https://picsum.photos/seed/post31/400/700',NULL,7800,567,1234,456,112000,0.99,'approved',NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day'),
('30000000-0000-0000-0000-000000000032','20000000-0000-0000-0000-000000000007','video','public','Types of people at the gym 🏋️😂','{"comedy","gym","funny"}','https://picsum.photos/seed/post32/400/700',NULL,6500,445,978,345,89000,0.99,'approved',NOW()-INTERVAL '3 days',NOW()-INTERVAL '3 days'),
('30000000-0000-0000-0000-000000000033','20000000-0000-0000-0000-000000000007','video','public','When Monday hits different 😩','{"comedy","monday","relatable"}','https://picsum.photos/seed/post33/400/700',NULL,5600,389,845,289,76500,0.98,'approved',NOW()-INTERVAL '6 days',NOW()-INTERVAL '6 days'),
('30000000-0000-0000-0000-000000000034','20000000-0000-0000-0000-000000000007','video','public','Me trying to cook for the first time 👨‍🍳💀','{"comedy","cooking","fail"}','https://picsum.photos/seed/post34/400/700',NULL,4300,312,678,234,62000,0.97,'approved',NOW()-INTERVAL '9 days',NOW()-INTERVAL '9 days'),
('30000000-0000-0000-0000-000000000035','20000000-0000-0000-0000-000000000007','video','public','Dating in 2026 be like... 💀','{"comedy","dating","relatable"}','https://picsum.photos/seed/post35/400/700',NULL,3400,245,567,189,49000,0.96,'approved',NOW()-INTERVAL '13 days',NOW()-INTERVAL '13 days'),
-- Creator 8 - Ethan Cole
('30000000-0000-0000-0000-000000000036','20000000-0000-0000-0000-000000000008','video','public','Speed painting a portrait in 60 seconds 🎨','{"art","speedpaint","portrait"}','https://picsum.photos/seed/post36/400/700',NULL,2100,145,456,112,31800,0.94,'approved',NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days'),
('30000000-0000-0000-0000-000000000037','20000000-0000-0000-0000-000000000008','video','public','Digital art tutorial for beginners 🖌️','{"digitalart","tutorial","beginner"}','https://picsum.photos/seed/post37/400/700',NULL,1670,112,312,78,25100,0.91,'approved',NOW()-INTERVAL '4 days',NOW()-INTERVAL '4 days'),
('30000000-0000-0000-0000-000000000038','20000000-0000-0000-0000-000000000008','video','public','My art supplies favorites 2026 🎨','{"art","supplies","tools"}','https://picsum.photos/seed/post38/400/700',NULL,890,67,178,34,13400,0.84,'approved',NOW()-INTERVAL '8 days',NOW()-INTERVAL '8 days'),
('30000000-0000-0000-0000-000000000039','20000000-0000-0000-0000-000000000008','video','public','Watercolor painting - peaceful 90 min session','{"watercolor","art","relaxing"}','https://picsum.photos/seed/post39/400/700',NULL,1230,89,245,56,18500,0.89,'approved',NOW()-INTERVAL '12 days',NOW()-INTERVAL '12 days'),
('30000000-0000-0000-0000-000000000040','20000000-0000-0000-0000-000000000008','video','public','Logo design process from idea to final 💡','{"design","logo","process"}','https://picsum.photos/seed/post40/400/700',NULL,760,45,156,23,11400,0.82,'approved',NOW()-INTERVAL '17 days',NOW()-INTERVAL '17 days'),
-- Creator 9 - Ryan Park
('30000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000009','video','public','3 crypto moves that made me $10k 📈','{"crypto","finance","trading"}','https://picsum.photos/seed/post41/400/700','https://test-streams.mux.dev/x36xhzz/url_0/index.m3u8',8900,678,1567,456,134000,0.99,'approved',NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day'),
('30000000-0000-0000-0000-000000000042','20000000-0000-0000-0000-000000000009','video','public','Personal finance for your 20s 💵','{"finance","money","personalfinance"}','https://picsum.photos/seed/post42/400/700',NULL,6700,489,1123,345,98000,0.99,'approved',NOW()-INTERVAL '3 days',NOW()-INTERVAL '3 days'),
('30000000-0000-0000-0000-000000000043','20000000-0000-0000-0000-000000000009','video','public','How I built my first $100k portfolio 📊','{"investing","portfolio","wealth"}','https://picsum.photos/seed/post43/400/700',NULL,5600,398,978,289,82000,0.98,'approved',NOW()-INTERVAL '6 days',NOW()-INTERVAL '6 days'),
('30000000-0000-0000-0000-000000000044','20000000-0000-0000-0000-000000000009','video','public','Passive income streams that work in 2026 💰','{"passiveincome","money","finance"}','https://picsum.photos/seed/post44/400/700',NULL,4300,312,789,234,63000,0.97,'approved',NOW()-INTERVAL '10 days',NOW()-INTERVAL '10 days'),
('30000000-0000-0000-0000-000000000045','20000000-0000-0000-0000-000000000009','video','public','Analyzing the market crash - what to do 📉','{"market","stocks","analysis"}','https://picsum.photos/seed/post45/400/700',NULL,3200,234,567,189,47000,0.96,'approved',NOW()-INTERVAL '14 days',NOW()-INTERVAL '14 days'),
-- Creator 10 - Tyler Brooks
('30000000-0000-0000-0000-000000000046','20000000-0000-0000-0000-000000000010','video','public','Summiting my 50th peak 🏔️ Emotional moment','{"hiking","mountains","outdoor"}','https://picsum.photos/seed/post46/400/700',NULL,3400,245,567,189,51000,0.96,'approved',NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days'),
('30000000-0000-0000-0000-000000000047','20000000-0000-0000-0000-000000000010','video','public','Camping gear essentials for beginners 🏕️','{"camping","gear","outdoor"}','https://picsum.photos/seed/post47/400/700',NULL,2100,145,345,112,31600,0.94,'approved',NOW()-INTERVAL '4 days',NOW()-INTERVAL '4 days'),
('30000000-0000-0000-0000-000000000048','20000000-0000-0000-0000-000000000010','video','public','Best hiking trails in the world 🌍','{"hiking","trails","travel"}','https://picsum.photos/seed/post48/400/700',NULL,1560,112,289,78,23400,0.91,'approved',NOW()-INTERVAL '7 days',NOW()-INTERVAL '7 days'),
('30000000-0000-0000-0000-000000000049','20000000-0000-0000-0000-000000000010','video','public','Surviving 3 days in the wilderness alone 🐻','{"survival","wilderness","outdoor"}','https://picsum.photos/seed/post49/400/700',NULL,4500,312,789,234,67500,0.98,'approved',NOW()-INTERVAL '11 days',NOW()-INTERVAL '11 days'),
('30000000-0000-0000-0000-000000000050','20000000-0000-0000-0000-000000000010','video','public','Night sky photography setup 🌌 Getting started','{"photography","nightsky","outdoor"}','https://picsum.photos/seed/post50/400/700',NULL,1890,134,345,89,28400,0.93,'approved',NOW()-INTERVAL '15 days',NOW()-INTERVAL '15 days')
ON CONFLICT (id) DO NOTHING;

-- ─── 7. Comments on first 5 posts ────────────────────────────────────────────
INSERT INTO public.comments (post_id, user_id, body, like_count, created_at) VALUES
('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Absolutely stunning view!! 😍',45,NOW()-INTERVAL '1 day 10 hours'),
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','Which mountain is this? Need to go here!',23,NOW()-INTERVAL '1 day 8 hours'),
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003','The lighting in this shot is unreal 🔥',18,NOW()-INTERVAL '1 day 6 hours'),
('30000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000002','This literally changed my morning routine 💪',67,NOW()-INTERVAL '20 hours'),
('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000001','Best fitness content on the platform!',34,NOW()-INTERVAL '18 hours'),
('30000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000002','I have the exact same setup!! Love it',89,NOW()-INTERVAL '22 hours'),
('30000000-0000-0000-0000-000000000016','10000000-0000-0000-0000-000000000002','Making this tonight!!',112,NOW()-INTERVAL '15 hours'),
('30000000-0000-0000-0000-000000000016','20000000-0000-0000-0000-000000000005','Looks absolutely delicious 🍝',78,NOW()-INTERVAL '14 hours'),
('30000000-0000-0000-0000-000000000031','10000000-0000-0000-0000-000000000002','THIS IS ME EVERY SINGLE DAY 😂😂😂',234,NOW()-INTERVAL '12 hours'),
('30000000-0000-0000-0000-000000000031','20000000-0000-0000-0000-000000000004','I felt this in my soul 💀',189,NOW()-INTERVAL '11 hours'),
('30000000-0000-0000-0000-000000000041','10000000-0000-0000-0000-000000000002','Can you do a more detailed video on this?',145,NOW()-INTERVAL '8 hours'),
('30000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000001','Been watching your content for 2 years!',98,NOW()-INTERVAL '7 hours')
ON CONFLICT DO NOTHING;

-- ─── 8. Reactions (likes + saves) from viewer ─────────────────────────────────
INSERT INTO public.reactions (post_id, user_id, type, created_at)
SELECT p.id, '10000000-0000-0000-0000-000000000002', 'like', NOW() - INTERVAL '1 hour'
FROM public.posts p
WHERE p.id IN (
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000006',
  '30000000-0000-0000-0000-000000000011',
  '30000000-0000-0000-0000-000000000016',
  '30000000-0000-0000-0000-000000000031',
  '30000000-0000-0000-0000-000000000041'
)
ON CONFLICT DO NOTHING;

INSERT INTO public.reactions (post_id, user_id, type, created_at)
SELECT p.id, '10000000-0000-0000-0000-000000000002', 'save', NOW() - INTERVAL '30 minutes'
FROM public.posts p
WHERE p.id IN (
  '30000000-0000-0000-0000-000000000006',
  '30000000-0000-0000-0000-000000000016',
  '30000000-0000-0000-0000-000000000031'
)
ON CONFLICT DO NOTHING;

-- ─── 9. Follows (viewer follows 5 creators) ──────────────────────────────────
INSERT INTO public.follows (follower_id, followee_id, created_at) VALUES
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',NOW()-INTERVAL '10 days'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',NOW()-INTERVAL '8 days'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000004',NOW()-INTERVAL '5 days'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000007',NOW()-INTERVAL '3 days'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000009',NOW()-INTERVAL '1 day')
ON CONFLICT DO NOTHING;

-- ─── 10. Live sessions (10 mock sessions) ────────────────────────────────────
INSERT INTO public.live_sessions (
  id, creator_id, livekit_room_name, title,
  thumbnail_url, status, visibility,
  peak_viewer_count, total_viewer_count, gift_total_credits,
  started_at, ended_at, created_at
) VALUES
('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','room-alex-1','Travel Q&A Live 🌍','https://picsum.photos/seed/live1/400/225','ended','public',2340,5670,1200,NOW()-INTERVAL '3 days',NOW()-INTERVAL '3 days' + INTERVAL '2 hours',NOW()-INTERVAL '3 days'),
('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','room-marco-1','Morning Workout LIVE 💪','https://picsum.photos/seed/live2/400/225','ended','public',1890,4230,890,NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days' + INTERVAL '1 hour',NOW()-INTERVAL '2 days'),
('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003','room-jake-1','Gaming session - viewer games 🎮','https://picsum.photos/seed/live3/400/225','ended','public',3450,7890,2100,NOW()-INTERVAL '1 day',NOW()-INTERVAL '1 day' + INTERVAL '3 hours',NOW()-INTERVAL '1 day'),
('40000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000004','room-carlos-1','Cooking live: Sunday dinner 🍳','https://picsum.photos/seed/live4/400/225','ended','public',2100,4560,1450,NOW()-INTERVAL '5 days',NOW()-INTERVAL '5 days' + INTERVAL '90 minutes',NOW()-INTERVAL '5 days'),
('40000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000005','room-david-1','Live beat making session 🎵','https://picsum.photos/seed/live5/400/225','ended','public',1230,2780,670,NOW()-INTERVAL '6 days',NOW()-INTERVAL '6 days' + INTERVAL '2 hours',NOW()-INTERVAL '6 days'),
('40000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000006','room-liam-1','Live HIIT training class 🏋️','https://picsum.photos/seed/live6/400/225','ended','public',890,1980,450,NOW()-INTERVAL '4 days',NOW()-INTERVAL '4 days' + INTERVAL '45 minutes',NOW()-INTERVAL '4 days'),
('40000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000007','room-noah-1','Comedy hour! Request your skits 😂','https://picsum.photos/seed/live7/400/225','ended','public',5670,12300,3400,NOW()-INTERVAL '2 days',NOW()-INTERVAL '2 days' + INTERVAL '2 hours',NOW()-INTERVAL '2 days'),
('40000000-0000-0000-0000-000000000008','20000000-0000-0000-0000-000000000008','room-ethan-1','Live portrait drawing 🎨','https://picsum.photos/seed/live8/400/225','ended','public',760,1650,280,NOW()-INTERVAL '7 days',NOW()-INTERVAL '7 days' + INTERVAL '3 hours',NOW()-INTERVAL '7 days'),
('40000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000009','room-ryan-1','Market analysis live 📈','https://picsum.photos/seed/live9/400/225','ended','public',4300,9870,2800,NOW()-INTERVAL '8 days',NOW()-INTERVAL '8 days' + INTERVAL '90 minutes',NOW()-INTERVAL '8 days'),
('40000000-0000-0000-0000-000000000010','20000000-0000-0000-0000-000000000010','room-tyler-1','Hiking trail planning live 🏔️','https://picsum.photos/seed/live10/400/225','ended','public',670,1450,230,NOW()-INTERVAL '9 days',NOW()-INTERVAL '9 days' + INTERVAL '1 hour',NOW()-INTERVAL '9 days')
ON CONFLICT (id) DO NOTHING;

-- ─── Done ─────────────────────────────────────────────────────────────────────
SELECT 'Seed content inserted successfully' AS status,
  (SELECT COUNT(*) FROM public.users WHERE id LIKE '20000000%') AS creators,
  (SELECT COUNT(*) FROM public.posts WHERE id LIKE '30000000%')  AS posts,
  (SELECT COUNT(*) FROM public.comments WHERE post_id LIKE '30000000%') AS comments,
  (SELECT COUNT(*) FROM public.reactions WHERE post_id LIKE '30000000%') AS reactions,
  (SELECT COUNT(*) FROM public.follows WHERE follower_id = '10000000-0000-0000-0000-000000000002') AS follows,
  (SELECT COUNT(*) FROM public.live_sessions WHERE id LIKE '40000000%') AS live_sessions;
