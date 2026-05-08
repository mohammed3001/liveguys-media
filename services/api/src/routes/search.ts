import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { searchPosts, searchCreators, searchStreams } from '../lib/search'

export const searchRouter = new Hono()

// GET /api/search?q=&type=posts|creators|streams|all&limit=20
// Public — no auth required. Falls back to Postgres ilike on Meilisearch failure.

searchRouter.get('/', async (c) => {
  const q     = (c.req.query('q') ?? '').trim()
  const type  = (c.req.query('type') ?? 'all') as 'posts' | 'creators' | 'streams' | 'all'
  const limit = Math.min(Number(c.req.query('limit') ?? 20), 50)

  if (!q) {
    return c.json({ data: { posts: [], creators: [], streams: [], source: 'empty' } })
  }

  const wantPosts    = type === 'all' || type === 'posts'
  const wantCreators = type === 'all' || type === 'creators'
  const wantStreams   = type === 'all' || type === 'streams'

  // ─── Meilisearch path ─────────────────────────────────────────────────────

  try {
    const [postsResult, creatorsResult, streamsResult] = await Promise.all([
      wantPosts    ? searchPosts(q, limit)    : Promise.resolve(null),
      wantCreators ? searchCreators(q, limit) : Promise.resolve(null),
      wantStreams  ? searchStreams(q, limit)   : Promise.resolve(null),
    ])

    return c.json({
      data: {
        posts:    postsResult?.hits    ?? [],
        creators: creatorsResult?.hits ?? [],
        streams:  streamsResult?.hits  ?? [],
        source:   'meilisearch',
      },
    })
  } catch {
    // ─── Fallback: Postgres ilike ────────────────────────────────────────────
    const ilike = `%${q}%`

    const [postsRes, creatorsRes, streamsRes] = await Promise.all([
      wantPosts
        ? supabase
            .from('posts')
            .select('id, type, caption, thumbnail_url, creator_id, view_count, like_count, published_at, profiles:creator_id(username, display_name)')
            .ilike('caption', ilike)
            .eq('visibility', 'public')
            .eq('moderation_status', 'approved')
            .is('deleted_at', null)
            .order('view_count', { ascending: false })
            .limit(limit)
        : Promise.resolve({ data: [] }),
      wantCreators
        ? supabase
            .from('profiles')
            .select('user_id, username, display_name, bio, avatar_url, follower_count, is_verified')
            .or(`username.ilike.${ilike},display_name.ilike.${ilike}`)
            .eq('is_creator', true)
            .order('follower_count', { ascending: false })
            .limit(limit)
        : Promise.resolve({ data: [] }),
      wantStreams
        ? supabase
            .from('live_sessions')
            .select('id, title, creator_id, viewer_count, started_at, profiles:creator_id(username, display_name)')
            .ilike('title', ilike)
            .eq('status', 'live')
            .order('viewer_count', { ascending: false })
            .limit(limit)
        : Promise.resolve({ data: [] }),
    ])

    return c.json({
      data: {
        posts:    (postsRes.data    ?? []).map(flattenProfile),
        creators: (creatorsRes.data ?? []).map(r => ({ ...r, id: (r as Record<string, unknown>).user_id })),
        streams:  (streamsRes.data  ?? []).map(flattenStreamProfile),
        source:   'postgres_fallback',
      },
    })
  }
})

function flattenProfile(r: Record<string, unknown>) {
  const p = r.profiles as Record<string, string> | null
  return {
    ...r,
    profiles: undefined,
    creator_username:     p?.username     ?? '',
    creator_display_name: p?.display_name ?? '',
  }
}

function flattenStreamProfile(r: Record<string, unknown>) {
  const p = r.profiles as Record<string, string> | null
  return {
    ...r,
    profiles: undefined,
    creator_username:     p?.username     ?? '',
    creator_display_name: p?.display_name ?? '',
  }
}
