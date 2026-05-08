import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import { rateLimit }      from '../lib/rate-limit'
import { supabase }       from '../lib/supabase'

export const storiesRouter = new Hono()

// 10 story creates per hour per user
const createLimit = rateLimit({ limit: 10, windowMs: 60 * 60_000, keyPrefix: 'rl:story_create' })
// 300 view records per minute (fast scrolling through stories)
const viewLimit   = rateLimit({ limit: 300, windowMs: 60_000, keyPrefix: 'rl:story_view' })

const createSchema = z.object({
  media_url:     z.string().url(),
  media_type:    z.enum(['image', 'video']),
  thumbnail_url: z.string().url().optional(),
  caption:       z.string().max(200).optional(),
})

// ── POST /api/stories — create story ─────────────────────────────────────────
storiesRouter.post('/', authMiddleware, createLimit, zValidator('json', createSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  const { data: story, error } = await supabase
    .from('stories')
    .insert({
      creator_id:    userId,
      media_url:     body.media_url,
      media_type:    body.media_type,
      thumbnail_url: body.thumbnail_url ?? null,
      caption:       body.caption ?? null,
    })
    .select('id, creator_id, media_url, media_type, thumbnail_url, caption, view_count, created_at, expires_at')
    .single()

  if (error) return c.json({ error: { code: 'STORY_CREATE_FAILED', message: error.message } }, 500)

  return c.json({ data: story }, 201)
})

// ── GET /api/stories/feed — active stories from followed creators ─────────────
// Returns creators with active stories, sorted by most recent story.
// Viewer's own viewed status included.
storiesRouter.get('/feed', authMiddleware, async (c) => {
  const userId = c.get('userId')

  // Followed creator IDs + own ID (see your own stories)
  const { data: followRows } = await supabase
    .from('follows')
    .select('following_id')
    .eq('follower_id', userId)

  const creatorIds: string[] = [
    userId,
    ...((followRows ?? []) as { following_id: string }[]).map(r => r.following_id),
  ]

  if (creatorIds.length === 0) return c.json({ data: { creators: [] } })

  // Active stories for those creators
  const now = new Date().toISOString()
  const { data: stories, error } = await supabase
    .from('stories')
    .select('id, creator_id, media_url, media_type, thumbnail_url, caption, view_count, created_at, expires_at')
    .in('creator_id', creatorIds)
    .gt('expires_at', now)
    .is('deleted_at', null)
    .eq('is_hidden', false)
    .eq('moderation_status', 'approved')
    .order('created_at', { ascending: false })

  if (error) return c.json({ error: { code: 'FEED_FAILED', message: error.message } }, 500)
  if (!stories || stories.length === 0) return c.json({ data: { creators: [] } })

  // Which story IDs has this viewer already seen?
  const storyIds = stories.map(s => s.id)
  const { data: viewRows } = await supabase
    .from('story_views')
    .select('story_id')
    .eq('viewer_id', userId)
    .in('story_id', storyIds)

  const seenSet = new Set(((viewRows ?? []) as { story_id: string }[]).map(r => r.story_id))

  // Fetch creator profiles
  const uniqueCreatorIds = [...new Set(stories.map(s => s.creator_id))]
  const { data: profiles } = await supabase
    .from('profiles')
    .select('user_id, display_name, username, avatar_url, is_verified')
    .in('user_id', uniqueCreatorIds)

  const profMap: Record<string, unknown> = {}
  for (const p of (profiles ?? []) as Array<{ user_id: string }>) {
    profMap[p.user_id] = p
  }

  // Group stories by creator
  const creatorMap = new Map<string, { creator: unknown; stories: unknown[]; unviewed_count: number }>()

  for (const story of stories) {
    const existing = creatorMap.get(story.creator_id)
    const withSeen = { ...story, is_viewed: seenSet.has(story.id) }

    if (existing) {
      existing.stories.push(withSeen)
      if (!seenSet.has(story.id)) existing.unviewed_count++
    } else {
      creatorMap.set(story.creator_id, {
        creator:        profMap[story.creator_id] ?? null,
        stories:        [withSeen],
        unviewed_count: seenSet.has(story.id) ? 0 : 1,
      })
    }
  }

  // Sort: creators with unviewed stories first, then by latest story
  const sorted = [...creatorMap.values()].sort((a, b) => {
    if (a.unviewed_count > 0 && b.unviewed_count === 0) return -1
    if (a.unviewed_count === 0 && b.unviewed_count > 0) return 1
    return 0
  })

  return c.json({ data: { creators: sorted } })
})

// ── GET /api/stories/creator/:userId — active stories for a specific creator ──
storiesRouter.get('/creator/:userId', async (c) => {
  const creatorId = c.req.param('userId')
  const now       = new Date().toISOString()

  const { data: stories, error } = await supabase
    .from('stories')
    .select('id, creator_id, media_url, media_type, thumbnail_url, caption, view_count, created_at, expires_at')
    .eq('creator_id', creatorId)
    .gt('expires_at', now)
    .is('deleted_at', null)
    .eq('is_hidden', false)
    .eq('moderation_status', 'approved')
    .order('created_at', { ascending: true })

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  return c.json({ data: { stories: stories ?? [] } })
})

// ── POST /api/stories/:id/view — record a view ────────────────────────────────
storiesRouter.post('/:id/view', authMiddleware, viewLimit, async (c) => {
  const userId  = c.get('userId')
  const storyId = c.req.param('id')

  // Verify story exists and is active
  const now = new Date().toISOString()
  const { data: story } = await supabase
    .from('stories')
    .select('id, creator_id')
    .eq('id', storyId)
    .gt('expires_at', now)
    .is('deleted_at', null)
    .eq('is_hidden', false)
    .single()

  if (!story) return c.json({ error: { code: 'STORY_NOT_FOUND', message: 'Story not found or expired' } }, 404)

  // Creators don't record views of their own stories
  if (story.creator_id === userId) return c.json({ data: { viewed: true } })

  // Upsert — idempotent, repeated views don't inflate count
  await supabase
    .from('story_views')
    .upsert({ story_id: storyId, viewer_id: userId }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true })

  return c.json({ data: { viewed: true } })
})

// ── DELETE /api/stories/:id — creator soft-deletes own story ─────────────────
storiesRouter.delete('/:id', authMiddleware, async (c) => {
  const userId  = c.get('userId')
  const storyId = c.req.param('id')

  const { data: story } = await supabase
    .from('stories')
    .select('creator_id')
    .eq('id', storyId)
    .is('deleted_at', null)
    .single()

  if (!story) return c.json({ error: { code: 'NOT_FOUND', message: 'Story not found' } }, 404)
  if (story.creator_id !== userId) return c.json({ error: { code: 'FORBIDDEN', message: 'Not your story' } }, 403)

  await supabase
    .from('stories')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', storyId)

  return new Response(null, { status: 204 })
})
