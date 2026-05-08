import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'

export const adminStoriesRouter = new Hono()

adminStoriesRouter.use('*', authMiddleware, requireAdmin)

const withReason = z.object({ reason: z.string().min(10, 'Reason must be at least 10 characters') })

// ── GET /api/admin/stories ────────────────────────────────────────────────────
adminStoriesRouter.get('/', async (c) => {
  const status    = c.req.query('status')     ?? undefined
  const creatorId = c.req.query('creator_id') ?? undefined
  const limit     = Math.min(Number(c.req.query('limit') ?? 20), 100)
  const cursor    = c.req.query('cursor')     ?? undefined

  let query = supabase
    .from('stories')
    .select('id, creator_id, media_url, media_type, thumbnail_url, caption, moderation_status, is_hidden, view_count, created_at, expires_at, deleted_at')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (status)    query = query.eq('moderation_status', status)
  if (creatorId) query = query.eq('creator_id', creatorId)
  if (cursor)    query = query.lt('created_at', cursor)

  const { data, error } = await query
  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  const nextCursor = data && data.length === limit ? data[data.length - 1].created_at : null

  return c.json({ data, meta: { cursor: nextCursor, hasMore: nextCursor !== null } })
})

// ── POST /api/admin/stories/:id/hide ─────────────────────────────────────────
adminStoriesRouter.post('/:id/hide', zValidator('json', withReason), async (c) => {
  const adminId = c.get('userId')
  const storyId = c.req.param('id')
  const { reason } = c.req.valid('json')

  const { error } = await supabase
    .from('stories')
    .update({ is_hidden: true })
    .eq('id', storyId)

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit('story.hidden', adminId, { storyId, reason })

  return c.json({ data: { hidden: true } })
})

// ── POST /api/admin/stories/:id/approve ──────────────────────────────────────
adminStoriesRouter.post('/:id/approve', zValidator('json', withReason), async (c) => {
  const adminId = c.get('userId')
  const storyId = c.req.param('id')
  const { reason } = c.req.valid('json')

  const { error } = await supabase
    .from('stories')
    .update({ moderation_status: 'approved', is_hidden: false })
    .eq('id', storyId)

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit('story.approved', adminId, { storyId, reason })

  return c.json({ data: { approved: true } })
})

// ── DELETE /api/admin/stories/:id — hard delete ───────────────────────────────
adminStoriesRouter.delete('/:id', zValidator('json', withReason), async (c) => {
  const adminId = c.get('userId')
  const storyId = c.req.param('id')
  const { reason } = c.req.valid('json')

  const { error } = await supabase
    .from('stories')
    .delete()
    .eq('id', storyId)

  if (error) return c.json({ error: { code: 'DELETE_FAILED', message: error.message } }, 500)

  await audit('story.deleted', adminId, { storyId, reason })

  return new Response(null, { status: 204 })
})
