import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { supabase }       from '../../lib/supabase'
import { approvePayout, rejectPayout, retryPayout } from '../../monetization/payout.service'

export const adminPayoutsRouter = new Hono()

adminPayoutsRouter.use('*', authMiddleware, requireAdmin)

// ─── GET /api/admin/payouts ───────────────────────────────────────────────────

adminPayoutsRouter.get('/', async (c) => {
  const status = c.req.query('status') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const cursor = c.req.query('cursor') ?? undefined

  let q = supabase
    .from('payouts')
    .select(`
      id, amount, currency, net_amount, platform_fee, status, gateway_code,
      retry_count, notes, approved_at, processed_at, created_at, creator_id,
      users!creator_id ( profiles ( display_name, username ) )
    `)
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (status) q = q.eq('status', status)
  if (cursor) q = q.lt('created_at', cursor)

  const { data, error } = await q
  if (error) return c.json({ error: { code: 'DB_ERROR', message: error.message } }, 500)

  const rows    = data ?? []
  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)

  return c.json({
    data: {
      items:      page,
      nextCursor: hasMore && page.length > 0 ? page[page.length - 1].created_at : null,
      hasMore,
    },
  })
})

// ─── POST /api/admin/payouts/:id/approve ─────────────────────────────────────

adminPayoutsRouter.post('/:id/approve', zValidator('json', z.object({
  notes: z.string().max(500).optional(),
})), async (c) => {
  const payoutId = c.req.param('id')
  const adminId  = c.get('userId')
  const { notes } = c.req.valid('json')
  const payout   = await approvePayout(payoutId, adminId, notes)
  return c.json({ data: payout })
})

// ─── POST /api/admin/payouts/:id/reject ──────────────────────────────────────

adminPayoutsRouter.post('/:id/reject', zValidator('json', z.object({
  notes: z.string().min(1).max(500),
})), async (c) => {
  const payoutId = c.req.param('id')
  const adminId  = c.get('userId')
  const { notes } = c.req.valid('json')
  const payout   = await rejectPayout(payoutId, adminId, notes)
  return c.json({ data: payout })
})

// ─── POST /api/admin/payouts/:id/retry ───────────────────────────────────────

adminPayoutsRouter.post('/:id/retry', async (c) => {
  const payoutId = c.req.param('id')
  const adminId  = c.get('userId')
  const payout   = await retryPayout(payoutId, adminId)
  return c.json({ data: payout })
})
