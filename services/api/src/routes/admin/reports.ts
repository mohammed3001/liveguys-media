import { Hono }       from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z }          from 'zod'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'

export const adminReportsRouter = new Hono()

adminReportsRouter.use('*', authMiddleware, requireAdmin)

// ─── GET /api/admin/reports ───────────────────────────────────────────────────

adminReportsRouter.get('/', async (c) => {
  const targetType = c.req.query('target_type') ?? undefined
  const status     = c.req.query('status')      ?? undefined
  const limit      = Math.min(Number(c.req.query('limit') ?? 20), 100)
  const cursor     = c.req.query('cursor')      ?? undefined

  let query = supabase
    .from('reports')
    .select('id, target_type, target_id, reason, status, created_at, reporter_id, users!reporter_id(profiles(display_name, username))')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (targetType) query = query.eq('target_type', targetType)
  if (status)     query = query.eq('status', status)
  if (cursor)     query = query.lt('created_at', cursor)

  const { data, error } = await query

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  const nextCursor = data && data.length === limit
    ? data[data.length - 1].created_at
    : null

  return c.json({ data, meta: { cursor: nextCursor, hasMore: nextCursor !== null } })
})

// ─── POST /api/admin/reports/:id/review ──────────────────────────────────────

const reviewSchema = z.object({
  action: z.enum(['actioned', 'dismissed']),
  reason: z.string().min(1, 'Reason is required'),
})

adminReportsRouter.post(
  '/:id/review',
  zValidator('json', reviewSchema),
  async (c) => {
    const reportId      = c.req.param('id')
    const { action, reason } = c.req.valid('json')
    const adminId       = c.get('userId')

    const { data: before } = await supabase
      .from('reports')
      .select('status, target_type, target_id')
      .eq('id', reportId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Report not found' } }, 404)

    await supabase
      .from('reports')
      .update({ status: action })
      .eq('id', reportId)

    const auditAction = action === 'actioned' ? 'report.actioned' : 'report.dismissed'

    await audit({
      action:     auditAction,
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'report',
      targetId:   reportId,
      before:     { status: before.status },
      after:      { status: action, reason },
    })

    return c.json({ data: { success: true, action, reason } })
  }
)
