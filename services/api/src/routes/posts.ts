import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }             from '../middleware/auth'
import { requireEligibility }        from '../middleware/guards'
import { rateLimit }                 from '../lib/rate-limit'
import { supabase }                  from '../lib/supabase'
import { audit }                     from '../lib/audit.service'
import { checkSubscriptionAccess }   from '../monetization/subscription.service'
import { checkPpvAccess }            from '../monetization/ppv.service'
import { createPost, getProfilePosts, getPost } from '../posts/post.service'
import { getFeed, getFollowingFeed, invalidateFeedForUser } from '../feed/feed.service'

export const postsRouter = new Hono()

// Feed is public-readable but optionally auth'd for personalisation
postsRouter.use('*', async (c, next) => {
  const header = c.req.header('Authorization')
  if (header?.startsWith('Bearer ')) {
    return authMiddleware(c, next)
  }
  c.set('userId', '')
  c.set('userRole', 'viewer')
  c.set('userCountry', 'IQ')
  return next()
})

// GET /api/posts/feed — public (anonymous) and authenticated; unified logic
postsRouter.get('/feed', async (c) => {
  const userId  = c.get('userId') || undefined   // '' → undefined for anonymous
  const country = c.get('userCountry')
  const cursor  = c.req.query('cursor') ?? undefined
  const limit   = Math.min(Number(c.req.query('limit') ?? 20), 50)

  const result = await getFeed({ userId, country, cursor, limit })
  return c.json({ data: result })
})

// GET /api/posts/following  — authenticated only; returns empty list when user follows nobody
postsRouter.get('/following', async (c) => {
  const userId = c.get('userId')
  if (!userId) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, 401)
  }

  const country = c.get('userCountry')
  const cursor  = c.req.query('cursor') ?? undefined
  const limit   = Math.min(Number(c.req.query('limit') ?? 20), 50)

  const result = await getFollowingFeed({ userId, country, cursor, limit })
  return c.json({ data: result })
})

// GET /api/posts/profile/:userId
postsRouter.get('/profile/:userId', async (c) => {
  const creatorId = c.req.param('userId')
  const viewerId  = c.get('userId') || undefined
  const cursor    = c.req.query('cursor') ?? undefined
  const limit     = Math.min(Number(c.req.query('limit') ?? 20), 50)

  const result = await getProfilePosts({ creatorId, viewerId, cursor, limit })
  return c.json({ data: result })
})

// ─── Shared: resolve post and enforce visibility access ───────────────────────
// Returns the post row or a Response error. Creator always has access.
async function resolvePostAccess(
  postId: string,
  viewerId: string,
): Promise<{ creatorId: string; visibility: string } | { error: Response }> {
  const { data: post } = await supabase
    .from('posts')
    .select('creator_id, visibility, moderation_status, deleted_at')
    .eq('id', postId)
    .single()

  if (!post || (post as Record<string, unknown>).deleted_at) {
    return { error: new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Post not found' } }), { status: 404 }) }
  }

  const p          = post as Record<string, unknown>
  const creatorId  = p.creator_id as string
  const visibility = p.visibility as string

  // Creator always has full access
  if (viewerId && viewerId === creatorId) return { creatorId, visibility }

  if (visibility === 'public') return { creatorId, visibility }

  if (!viewerId) {
    return { error: new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }), { status: 401 }) }
  }

  if (visibility === 'subscribers') {
    const subscribed = await checkSubscriptionAccess(viewerId, creatorId)
    if (!subscribed) {
      return { error: new Response(JSON.stringify({ error: { code: 'SUBSCRIPTION_REQUIRED', message: 'Subscribe to view comments on this post' } }), { status: 403 }) }
    }
    return { creatorId, visibility }
  }

  if (visibility === 'ppv') {
    const purchased = await checkPpvAccess(viewerId, 'post', postId)
    if (!purchased) {
      return { error: new Response(JSON.stringify({ error: { code: 'PURCHASE_REQUIRED', message: 'Purchase this post to view its comments' } }), { status: 403 }) }
    }
    return { creatorId, visibility }
  }

  return { creatorId, visibility }
}

const commentRateLimit = rateLimit({ limit: 20, windowMs: 60_000, keyPrefix: 'rl:comment' })

// GET /api/posts/:id/comments
postsRouter.get('/:id/comments', async (c) => {
  const postId   = c.req.param('id')
  const viewerId = c.get('userId') ?? ''
  const cursor   = c.req.query('cursor') ?? undefined
  const limit    = Math.min(Number(c.req.query('limit') ?? 30), 100)

  const access = await resolvePostAccess(postId, viewerId)
  if ('error' in access) {
    const res = access.error
    return c.json(JSON.parse(await res.text()), res.status as 401 | 403 | 404)
  }

  let query = supabase
    .from('comments')
    .select('id, body, parent_id, is_pinned, like_count, created_at, user_id')
    .eq('post_id', postId)
    .is('deleted_at', null)
    .is('parent_id', null)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })

  if (cursor) query = (query as typeof query).lt('created_at', cursor)

  const { data: comments, error } = await query.limit(limit)
  if (error) return c.json({ error: { code: 'COMMENTS_FAILED', message: error.message } }, 500)

  const userIds = [...new Set((comments ?? []).map(c => c.user_id))]
  const profileMap: Record<string, unknown> = {}
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles').select('user_id, display_name, username, avatar_url')
      .in('user_id', userIds)
    for (const p of profiles ?? []) profileMap[p.user_id] = p
  }

  const items = (comments ?? []).map(c => ({ ...c, profile: profileMap[c.user_id] ?? null }))

  return c.json({
    data: {
      items,
      nextCursor: items.length === limit ? items[items.length - 1].created_at : null,
    },
  })
})

// POST /api/posts/:id/comments
postsRouter.post(
  '/:id/comments',
  commentRateLimit,
  zValidator('json', z.object({
    body:     z.string().min(1).max(1000),
    parentId: z.string().uuid().optional(),
  })),
  async (c) => {
    const userId = c.get('userId') ?? ''
    if (!userId) return c.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, 401)

    const postId = c.req.param('id')

    const access = await resolvePostAccess(postId, userId)
    if ('error' in access) {
      const res = access.error
      return c.json(JSON.parse(await res.text()), res.status as 401 | 403 | 404)
    }

    const { body, parentId } = c.req.valid('json')

    const { data: comment, error } = await supabase
      .from('comments')
      .insert({ post_id: postId, user_id: userId, body, parent_id: parentId ?? null })
      .select('id, body, parent_id, created_at, user_id')
      .single()

    if (error) return c.json({ error: { code: 'COMMENT_FAILED', message: error.message } }, 500)

    // comment_count is updated by DB trigger on comments INSERT (migration 009)
    await audit({
      action:     'post.commented',
      actorType:  'user',
      actorId:    userId,
      targetType: 'post',
      targetId:   postId,
    })

    return c.json({ data: comment }, 201)
  }
)

// GET /api/posts/:id
postsRouter.get('/:id', async (c) => {
  const postId   = c.req.param('id')
  const viewerId = c.get('userId') || undefined

  const post = await getPost(postId, viewerId)
  return c.json({ data: post })
})

// POST /api/posts  — requires auth + creator/admin role
const createSchema = z.object({
  assetId:    z.string().uuid(),
  type:       z.enum(['video', 'image', 'text']),
  caption:    z.string().max(2200).optional(),
  hashtags:   z.array(z.string().max(100)).max(30).optional(),
  visibility: z.enum(['public', 'subscribers', 'ppv']).default('public'),
  price:      z.number().positive().optional(),
})

postsRouter.post('/', requireEligibility('publish_content'), zValidator('json', createSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  const post = await createPost({ creatorId: userId, ...body })
  await invalidateFeedForUser(userId).catch(() => {})
  return c.json({ data: post }, 201)
})
