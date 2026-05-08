import { supabase }                                                       from '../lib/supabase'
import { getCached, setCached, feedKey, followingFeedKey, deleteCached } from '../lib/cache'

export interface FeedParams {
  userId?:  string
  country:  string
  cursor?:  string
  limit?:   number
}

interface FeedResult {
  items:      unknown[]
  nextCursor: string | null
  hasMore:    boolean
}

// Additive boost multipliers — engagement_score stays the primary signal
const BOOST_FOLLOWED = 0.5   // +50%  for creators the viewer follows
const BOOST_LIVE     = 1.0   // +100% for creators currently streaming live
const BOOST_FEATURED = 0.2   // +20%  for admin-curated featured creators

interface RawPost {
  id:               string
  type:             string
  visibility:       string
  caption:          string | null
  hashtags:         unknown
  hls_url:          string | null
  thumbnail_url:    string | null
  like_count:       number
  comment_count:    number
  save_count:       number
  share_count:      number
  view_count:       number
  engagement_score: number | null
  published_at:     string
  created_at:       string
  creator_id:       string
}

const POST_SELECT = `
  id, type, visibility, caption, hashtags, hls_url, thumbnail_url,
  like_count, comment_count, save_count, share_count, view_count,
  engagement_score, published_at, created_at, creator_id
`

function applyBoosts(
  posts:       RawPost[],
  followedIds: Set<string>,
  liveIds:     Set<string>,
  featuredIds: Set<string>,
): RawPost[] {
  if (followedIds.size === 0 && liveIds.size === 0 && featuredIds.size === 0) return posts

  const scored = posts.map(p => ({
    post:           p,
    effectiveScore: (p.engagement_score ?? 0) * (
      1
      + (followedIds.has(p.creator_id) ? BOOST_FOLLOWED : 0)
      + (liveIds.has(p.creator_id)     ? BOOST_LIVE     : 0)
      + (featuredIds.has(p.creator_id) ? BOOST_FEATURED : 0)
    ),
  }))

  scored.sort((a, b) =>
    b.effectiveScore - a.effectiveScore || (a.post.id < b.post.id ? 1 : -1)
  )

  return scored.map(s => s.post)
}

async function enrichWithProfiles<T extends { creator_id: string }>(posts: T[]) {
  if (posts.length === 0) return posts as (T & { profiles: unknown })[]
  const creatorIds = [...new Set(posts.map(p => p.creator_id))]
  const { data: profiles } = await supabase
    .from('profiles')
    .select('user_id, display_name, username, avatar_url, is_verified')
    .in('user_id', creatorIds)
  const profileMap: Record<string, unknown> = {}
  for (const p of profiles ?? []) profileMap[(p as { user_id: string }).user_id] = p
  return posts.map(p => ({ ...p, profiles: profileMap[p.creator_id] ?? null }))
}

export async function getFeed(params: FeedParams): Promise<FeedResult> {
  const { userId, country, cursor, limit = 20 } = params

  const cacheKey = feedKey(userId, cursor)
  const cached   = await getCached<FeedResult>(cacheKey)
  if (cached) return cached

  const fetchLimit = (limit + 1) * 2

  // Round 1 — parallel: blocks + follows + live sessions + featured creators
  const [blockRows, followRows, liveRows, featuredRows] = await Promise.all([
    userId
      ? supabase.from('blocks').select('blocker_id, blocked_id')
          .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
          .then(r => r.data ?? [])
      : Promise.resolve([] as { blocker_id: string; blocked_id: string }[]),
    userId
      ? supabase.from('follows').select('followee_id')
          .eq('follower_id', userId)
          .then(r => r.data ?? [])
      : Promise.resolve([] as { followee_id: string }[]),
    supabase.from('live_sessions').select('creator_id')
      .eq('status', 'live')
      .then(r => r.data ?? []),
    supabase.from('profiles').select('user_id')
      .eq('is_featured', true)
      .then(r => r.data ?? []),
  ])

  const blockedIds  = blockRows.map(r =>
    (r as { blocker_id: string; blocked_id: string }).blocker_id === userId
      ? (r as { blocker_id: string; blocked_id: string }).blocked_id
      : (r as { blocker_id: string; blocked_id: string }).blocker_id
  )
  const followedIds = new Set<string>(followRows.map(r => (r as { followee_id: string }).followee_id))
  const liveIds     = new Set<string>(liveRows.map(r => (r as { creator_id: string }).creator_id))
  const featuredIds = new Set<string>(featuredRows.map(r => (r as { user_id: string }).user_id))

  // Round 2 — posts query (uses blockedIds from Round 1)
  let query = supabase
    .from('posts')
    .select(POST_SELECT)
    .is('deleted_at', null)
    .eq('moderation_status', 'approved')
    .eq('visibility', 'public')
    .or(`country_restrictions.is.null,country_restrictions.eq.{},country_restrictions.not.cs.{${country}}`)
    .order('engagement_score', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(fetchLimit)

  if (cursor) {
    const [scoreStr, id] = cursor.split('|')
    const score = parseFloat(scoreStr)
    if (!isNaN(score) && id) {
      query = query.or(`engagement_score.lt.${score},and(engagement_score.eq.${score},id.lt.${id})`)
    }
  }

  if (blockedIds.length > 0) {
    query = query.not('creator_id', 'in', `(${blockedIds.join(',')})`)
  }

  const { data: posts, error } = await query
  if (error) throw new Error(error.message)

  const allPosts = (posts ?? []) as unknown as RawPost[]

  // Apply additive boosts and re-sort within this fetched batch
  const boosted = applyBoosts(allPosts, followedIds, liveIds, featuredIds)
  const page    = boosted.slice(0, limit)

  // Round 3 — parallel: reactions + profiles enrichment
  const postIds = page.map(p => p.id)
  let reactionMap: Record<string, { liked: boolean; saved: boolean }> = {}

  if (userId && postIds.length > 0) {
    const { data: reactions } = await supabase
      .from('reactions')
      .select('post_id, type')
      .eq('user_id', userId)
      .in('post_id', postIds)

    for (const r of reactions ?? []) {
      const rx = r as { post_id: string; type: string }
      if (!reactionMap[rx.post_id]) reactionMap[rx.post_id] = { liked: false, saved: false }
      if (rx.type === 'like') reactionMap[rx.post_id].liked = true
      if (rx.type === 'save') reactionMap[rx.post_id].saved = true
    }
  }

  const enriched = await enrichWithProfiles(page)

  const items = enriched.map(p => ({
    ...p,
    isLiked: reactionMap[p.id]?.liked ?? false,
    isSaved: reactionMap[p.id]?.saved ?? false,
  }))

  const hasMore    = allPosts.length > limit
  const lastPost   = page[page.length - 1]
  const nextCursor = hasMore && lastPost
    ? `${lastPost.engagement_score ?? 0}|${lastPost.id}`
    : null

  const result: FeedResult = { items, nextCursor, hasMore }

  const ttl = userId ? 30 : 60
  await setCached(cacheKey, result, ttl)

  return result
}

/** Invalidate all feed caches for a specific user, their following feed, and anonymous feeds. */
export async function invalidateFeedForUser(userId: string): Promise<void> {
  await Promise.all([
    deleteCached(`feed:${userId}:*`),
    deleteCached(`feed:following:${userId}:*`),
    deleteCached('feed:anon:*'),
  ])
}

export async function getFollowingFeed(params: FeedParams): Promise<FeedResult> {
  const { userId, country, cursor, limit = 20 } = params
  if (!userId) return { items: [], nextCursor: null, hasMore: false }

  const cacheKey = followingFeedKey(userId, cursor)
  const cached   = await getCached<FeedResult>(cacheKey)
  if (cached) return cached

  const { data: followRows } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', userId)

  if (!followRows || followRows.length === 0) {
    return { items: [], nextCursor: null, hasMore: false }
  }

  const followeeIds = followRows.map(r => r.followee_id as string)

  let query = supabase
    .from('posts')
    .select(POST_SELECT)
    .is('deleted_at', null)
    .eq('moderation_status', 'approved')
    .eq('visibility', 'public')
    .in('creator_id', followeeIds)
    .or(`country_restrictions.is.null,country_restrictions.eq.{},country_restrictions.not.cs.{${country}}`)
    .order('published_at', { ascending: false })
    .limit(limit + 1)

  if (cursor) {
    query = query.lt('published_at', cursor)
  }

  const { data: posts, error } = await query
  if (error) throw new Error(error.message)

  const filtered = posts ?? []
  const page     = filtered.slice(0, limit)
  const postIds  = page.map(p => p.id)
  let reactionMap: Record<string, { liked: boolean; saved: boolean }> = {}

  if (postIds.length > 0) {
    const { data: reactions } = await supabase
      .from('reactions')
      .select('post_id, type')
      .eq('user_id', userId)
      .in('post_id', postIds)

    for (const r of reactions ?? []) {
      const rx = r as { post_id: string; type: string }
      if (!reactionMap[rx.post_id]) reactionMap[rx.post_id] = { liked: false, saved: false }
      if (rx.type === 'like') reactionMap[rx.post_id].liked = true
      if (rx.type === 'save') reactionMap[rx.post_id].saved = true
    }
  }

  const enriched = await enrichWithProfiles(page as unknown as RawPost[])

  const items = enriched.map(p => ({
    ...p,
    isLiked: reactionMap[(p as { id: string }).id]?.liked ?? false,
    isSaved: reactionMap[(p as { id: string }).id]?.saved ?? false,
  }))

  const hasMore    = filtered.length > limit
  const lastPost   = items[items.length - 1]
  const nextCursor = hasMore && lastPost
    ? (lastPost as unknown as { published_at: string }).published_at
    : null

  const result: FeedResult = { items, nextCursor, hasMore }
  await setCached(cacheKey, result, 30)

  return result
}
