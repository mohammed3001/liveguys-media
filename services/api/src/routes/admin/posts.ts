import { Hono }       from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z }          from 'zod'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'
import { deletePost, upsertPost } from '../../lib/search'
import { deleteCached } from '../../lib/cache'

export const adminPostsRouter = new Hono()

adminPostsRouter.use('*', authMiddleware, requireAdmin)

const withReason = z.object({ reason: z.string().min(10, 'Reason must be at least 10 characters') })

// ─── GET /api/admin/posts ─────────────────────────────────────────────────────

adminPostsRouter.get('/', async (c) => {
  const type       = c.req.query('type')       ?? undefined
  const visibility = c.req.query('visibility') ?? undefined
  const status     = c.req.query('status')     ?? undefined
  const creatorId  = c.req.query('creator_id') ?? undefined
  const limit      = Math.min(Number(c.req.query('limit') ?? 20), 100)
  const cursor     = c.req.query('cursor')     ?? undefined

  let query = supabase
    .from('posts')
    .select('id, type, visibility, caption, moderation_status, like_count, comment_count, view_count, deleted_at, created_at, creator_id, users!creator_id(profiles(display_name, username))')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (type)       query = query.eq('type', type)
  if (visibility) query = query.eq('visibility', visibility)
  if (status)     query = query.eq('moderation_status', status)
  if (creatorId)  query = query.eq('creator_id', creatorId)
  if (cursor)     query = query.lt('created_at', cursor)

  const { data, error } = await query

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  const nextCursor = data && data.length === limit
    ? data[data.length - 1].created_at
    : null

  return c.json({ data, meta: { cursor: nextCursor, hasMore: nextCursor !== null } })
})

// ─── GET /api/admin/posts/:id ─────────────────────────────────────────────────

adminPostsRouter.get('/:id', async (c) => {
  const postId = c.req.param('id')

  const [{ data: post }, { data: assets }] = await Promise.all([
    supabase
      .from('posts')
      .select('id, type, visibility, caption, moderation_status, like_count, comment_count, view_count, deleted_at, created_at, creator_id, users!creator_id(profiles(display_name, username))')
      .eq('id', postId)
      .single(),
    supabase
      .from('media_assets')
      .select('id, mime_type, url, thumbnail_url, moderation_status, moderation_flags')
      .eq('post_id', postId),
  ])

  if (!post) return c.json({ error: { code: 'NOT_FOUND', message: 'Post not found' } }, 404)

  return c.json({ data: { post, assets: assets ?? [] } })
})

// ─── POST /api/admin/posts/:id/hide ──────────────────────────────────────────

adminPostsRouter.post(
  '/:id/hide',
  zValidator('json', withReason),
  async (c) => {
    const postId  = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId = c.get('userId')

    const { data: before } = await supabase
      .from('posts')
      .select('moderation_status')
      .eq('id', postId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Post not found' } }, 404)

    await supabase
      .from('posts')
      .update({ moderation_status: 'rejected' })
      .eq('id', postId)

    deletePost(postId)

    await audit({
      action:     'post.hidden',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'post',
      targetId:   postId,
      before:     { moderation_status: before.moderation_status },
      after:      { moderation_status: 'rejected', reason },
    })

    await Promise.all([
      deleteCached('feed:*'),
      deleteCached('discover:*'),
    ])
    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/posts/:id/restore ───────────────────────────────────────

adminPostsRouter.post(
  '/:id/restore',
  zValidator('json', withReason),
  async (c) => {
    const postId  = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId = c.get('userId')

    const { data: before } = await supabase
      .from('posts')
      .select('moderation_status, deleted_at')
      .eq('id', postId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Post not found' } }, 404)

    const { data: restored } = await supabase
      .from('posts')
      .update({ moderation_status: 'approved', deleted_at: null })
      .eq('id', postId)
      .select('type, caption, thumbnail_url, creator_id, view_count, like_count, published_at, profiles:creator_id(username, display_name)')
      .single()

    if (restored) {
      const p = restored as Record<string, unknown>
      const profile = p.profiles as Record<string, string> | null
      upsertPost({
        id:                   postId,
        type:                 p.type as string,
        caption:              (p.caption as string | null) ?? '',
        thumbnail_url:        (p.thumbnail_url as string | null) ?? null,
        creator_id:           p.creator_id as string,
        creator_username:     profile?.username     ?? '',
        creator_display_name: profile?.display_name ?? '',
        view_count:           (p.view_count  as number) ?? 0,
        like_count:           (p.like_count  as number) ?? 0,
        published_at:         p.published_at as string,
      })
    }

    await audit({
      action:     'post.restored',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'post',
      targetId:   postId,
      before:     { moderation_status: before.moderation_status, deleted_at: before.deleted_at },
      after:      { moderation_status: 'approved', deleted_at: null, reason },
    })

    await Promise.all([
      deleteCached('feed:*'),
      deleteCached('discover:*'),
    ])
    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/posts/:id/delete ────────────────────────────────────────

adminPostsRouter.post(
  '/:id/delete',
  zValidator('json', withReason),
  async (c) => {
    const postId  = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId = c.get('userId')

    const { data: before } = await supabase
      .from('posts')
      .select('moderation_status, deleted_at')
      .eq('id', postId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Post not found' } }, 404)

    const now = new Date().toISOString()

    await supabase
      .from('posts')
      .update({ deleted_at: now })
      .eq('id', postId)

    deletePost(postId)

    await audit({
      action:     'post.deleted',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'post',
      targetId:   postId,
      before:     { deleted_at: before.deleted_at },
      after:      { deleted_at: now, reason },
    })

    await Promise.all([
      deleteCached('feed:*'),
      deleteCached('discover:*'),
    ])
    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/posts/:id/feature ───────────────────────────────────────

adminPostsRouter.post(
  '/:id/feature',
  zValidator('json', withReason),
  async (c) => {
    const postId  = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId = c.get('userId')

    const { data: before } = await supabase
      .from('posts')
      .select('moderation_status')
      .eq('id', postId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Post not found' } }, 404)

    await supabase
      .from('posts')
      .update({ is_featured: true })
      .eq('id', postId)

    await audit({
      action:     'post.featured',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'post',
      targetId:   postId,
      before:     { is_featured: false },
      after:      { is_featured: true, reason },
    })

    await Promise.all([
      deleteCached('feed:*'),
      deleteCached('discover:*'),
    ])
    return c.json({ data: { success: true, reason } })
  }
)
