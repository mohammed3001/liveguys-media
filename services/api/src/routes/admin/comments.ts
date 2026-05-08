import { Hono }       from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z }          from 'zod'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'

export const adminCommentsRouter = new Hono()

adminCommentsRouter.use('*', authMiddleware, requireAdmin)

const withReason = z.object({ reason: z.string().min(10, 'Reason must be at least 10 characters') })

// ─── GET /api/admin/comments ──────────────────────────────────────────────────

adminCommentsRouter.get('/', async (c) => {
  const postId = c.req.query('post_id') ?? undefined
  const userId = c.req.query('user_id') ?? undefined
  const hidden = c.req.query('hidden')  ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 20), 100)
  const cursor = c.req.query('cursor')  ?? undefined

  let query = supabase
    .from('comments')
    .select('id, body, post_id, user_id, deleted_at, created_at, users!user_id(profiles(display_name, username))')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (postId) query = query.eq('post_id', postId)
  if (userId) query = query.eq('user_id', userId)

  if (hidden === 'true')  query = query.not('deleted_at', 'is', null)
  if (hidden === 'false') query = query.is('deleted_at', null)

  if (cursor) query = query.lt('created_at', cursor)

  const { data, error } = await query

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  const nextCursor = data && data.length === limit
    ? data[data.length - 1].created_at
    : null

  return c.json({ data, meta: { cursor: nextCursor, hasMore: nextCursor !== null } })
})

// ─── POST /api/admin/comments/:id/delete ─────────────────────────────────────

adminCommentsRouter.post(
  '/:id/delete',
  zValidator('json', withReason),
  async (c) => {
    const commentId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId   = c.get('userId')

    const { data: before } = await supabase
      .from('comments')
      .select('deleted_at, body')
      .eq('id', commentId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Comment not found' } }, 404)

    const now = new Date().toISOString()

    await supabase
      .from('comments')
      .update({ deleted_at: now })
      .eq('id', commentId)

    await audit({
      action:     'comment.deleted',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'comment',
      targetId:   commentId,
      before:     { deleted_at: before.deleted_at },
      after:      { deleted_at: now, reason },
    })

    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/comments/:id/restore ────────────────────────────────────

adminCommentsRouter.post(
  '/:id/restore',
  zValidator('json', withReason),
  async (c) => {
    const commentId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId   = c.get('userId')

    const { data: before } = await supabase
      .from('comments')
      .select('deleted_at')
      .eq('id', commentId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Comment not found' } }, 404)

    await supabase
      .from('comments')
      .update({ deleted_at: null })
      .eq('id', commentId)

    await audit({
      action:     'comment.restored',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'comment',
      targetId:   commentId,
      before:     { deleted_at: before.deleted_at },
      after:      { deleted_at: null, reason },
    })

    return c.json({ data: { success: true, reason } })
  }
)
