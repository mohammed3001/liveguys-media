import { Hono }            from 'hono'
import { supabase }        from '../lib/supabase'
import { getCached, setCached } from '../lib/cache'

export const discoverRouter = new Hono()

const CACHE_KEY = 'discover:v1'
const LIVE_TTL  = 60        // 60 s — live_now must stay fresh
const MAIN_TTL  = 300       // 5 min — featured/trending is stable

// ─── GET /api/discover ────────────────────────────────────────────────────────
// Public, no auth required. Returns 4 sections in one round-trip.
// Response shape:
//   { data: { live_now, trending_posts, featured_creators, featured_posts } }

discoverRouter.get('/', async (c) => {
  const cached = await getCached<DiscoverResult>(CACHE_KEY)
  if (cached) return c.json({ data: cached })

  const [
    { data: liveRows },
    { data: trendingRows },
    { data: featuredCreatorRows },
    { data: featuredPostRows },
  ] = await Promise.all([
    // Live Now — top 8 active streams by current viewer count
    supabase
      .from('live_sessions')
      .select('id, title, viewer_count, thumbnail_url, creator_id, profiles:creator_id(username, display_name, avatar_url, is_verified)')
      .eq('status', 'live')
      .order('viewer_count', { ascending: false })
      .limit(8),

    // Trending Posts — top 20 approved public posts by engagement_score
    supabase
      .from('posts')
      .select('id, type, caption, thumbnail_url, view_count, like_count, engagement_score, creator_id, profiles:creator_id(username, display_name, avatar_url, is_verified)')
      .eq('visibility', 'public')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('engagement_score', { ascending: false })
      .order('id', { ascending: false })
      .limit(20),

    // Featured Creators — admin-curated (is_featured=true), ordered by follower_count
    supabase
      .from('profiles')
      .select('user_id, username, display_name, avatar_url, is_verified, follower_count, is_featured')
      .eq('is_creator', true)
      .eq('is_featured', true)
      .order('follower_count', { ascending: false })
      .limit(10),

    // Featured Posts — admin-curated (is_featured=true), newest first
    supabase
      .from('posts')
      .select('id, type, caption, thumbnail_url, view_count, like_count, engagement_score, creator_id, profiles:creator_id(username, display_name, avatar_url, is_verified)')
      .eq('is_featured', true)
      .eq('visibility', 'public')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(6),
  ])

  // Fallback: if no admin-featured creators, show top creators by follower_count
  let creators = featuredCreatorRows ?? []
  if (creators.length === 0) {
    const { data: topCreators } = await supabase
      .from('profiles')
      .select('user_id, username, display_name, avatar_url, is_verified, follower_count, is_featured')
      .eq('is_creator', true)
      .order('follower_count', { ascending: false })
      .limit(8)
    creators = topCreators ?? []
  }

  const result: DiscoverResult = {
    live_now:          liveRows          ?? [],
    trending_posts:    trendingRows      ?? [],
    featured_creators: creators,
    featured_posts:    featuredPostRows  ?? [],
  }

  // live_now uses shorter TTL so streams appear/disappear within 1 minute
  await setCached(CACHE_KEY, result, LIVE_TTL)
  return c.json({ data: result })
})

interface DiscoverResult {
  live_now:          unknown[]
  trending_posts:    unknown[]
  featured_creators: unknown[]
  featured_posts:    unknown[]
}
