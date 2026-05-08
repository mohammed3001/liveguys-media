-- 001_core_schema.sql
-- Core users, profiles, and creator settings

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── Users ───────────────────────────────────────────────────────────────────

CREATE TABLE public.users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE,
  phone       TEXT UNIQUE,
  role        TEXT NOT NULL DEFAULT 'viewer'
              CHECK (role IN ('viewer', 'creator', 'admin')),
  country_code CHAR(2),
  date_of_birth DATE,
  kyc_status  TEXT NOT NULL DEFAULT 'none'
              CHECK (kyc_status IN ('none', 'pending', 'approved', 'rejected', 'expired')),
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.profiles (
  user_id        UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  display_name   TEXT NOT NULL,
  username       TEXT UNIQUE NOT NULL,
  bio            TEXT,
  avatar_url     TEXT,
  cover_url      TEXT,
  is_creator     BOOLEAN NOT NULL DEFAULT false,
  is_verified    BOOLEAN NOT NULL DEFAULT false,
  tier           TEXT NOT NULL DEFAULT 'free',
  follower_count INT NOT NULL DEFAULT 0,
  following_count INT NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.creator_settings (
  user_id                  UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  subscription_price_usd   NUMERIC(10,2),
  private_room_threshold   INT NOT NULL DEFAULT 100,
  payout_method            TEXT,
  payout_account_ref       TEXT,
  commission_override      NUMERIC(5,2),
  adult_content_enabled    BOOLEAN NOT NULL DEFAULT false,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Social Graph ─────────────────────────────────────────────────────────────

CREATE TABLE public.follows (
  follower_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  followee_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, followee_id)
);

CREATE TABLE public.blocks (
  blocker_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);

-- ─── Content ──────────────────────────────────────────────────────────────────

CREATE TABLE public.posts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type              TEXT NOT NULL CHECK (type IN ('video', 'image', 'text')),
  visibility        TEXT NOT NULL DEFAULT 'public'
                    CHECK (visibility IN ('public', 'subscribers', 'ppv')),
  price             NUMERIC(10,2),
  hls_url           TEXT,
  thumbnail_url     TEXT,
  caption           TEXT,
  hashtags          TEXT[] DEFAULT '{}',
  moderation_status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (moderation_status IN ('pending', 'approved', 'rejected', 'manual_review')),
  view_count        INT NOT NULL DEFAULT 0,
  like_count        INT NOT NULL DEFAULT 0,
  comment_count     INT NOT NULL DEFAULT 0,
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.media_assets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id           UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  original_key      TEXT NOT NULL,
  hls_master        TEXT,
  hls_360p          TEXT,
  hls_720p          TEXT,
  hls_1080p         TEXT,
  thumbnail_url     TEXT,
  duration_sec      INT,
  phash             TEXT,
  file_size_bytes   BIGINT,
  moderation_status TEXT NOT NULL DEFAULT 'pending',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.reactions (
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id    UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  type       TEXT NOT NULL DEFAULT 'like' CHECK (type IN ('like', 'save')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id, type)
);

CREATE TABLE public.comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.users(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('user', 'post', 'comment', 'stream')),
  target_id   UUID NOT NULL,
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'reviewed', 'actioned', 'dismissed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX idx_posts_creator_id ON public.posts(creator_id);
CREATE INDEX idx_posts_created_at ON public.posts(created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_follows_followee ON public.follows(followee_id);
CREATE INDEX idx_media_assets_post_id ON public.media_assets(post_id);
CREATE INDEX idx_comments_post_id ON public.comments(post_id);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own" ON public.users FOR ALL USING (id = auth.uid());
CREATE POLICY "profiles_public_read" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "profiles_own_write" ON public.profiles FOR ALL USING (user_id = auth.uid());
CREATE POLICY "creator_settings_own" ON public.creator_settings FOR ALL USING (user_id = auth.uid());
CREATE POLICY "posts_public_read" ON public.posts FOR SELECT USING (visibility = 'public' AND deleted_at IS NULL AND moderation_status = 'approved');
CREATE POLICY "posts_own_write" ON public.posts FOR ALL USING (creator_id = auth.uid());
