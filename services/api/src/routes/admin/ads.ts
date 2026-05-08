import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import {
  adminListCampaigns,
  adminListPendingCreatives,
  approveCreative,
  rejectCreative,
} from '../../ads/ad.service'

export const adminAdsRouter = new Hono()

adminAdsRouter.use('*', authMiddleware, requireAdmin)

// ─── GET /api/admin/ads/campaigns ────────────────────────────────────────────

adminAdsRouter.get('/campaigns', async (c) => {
  const status = (c.req.query('status') ?? undefined) as 'draft' | 'active' | 'paused' | 'ended' | undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const cursor = c.req.query('cursor') ?? undefined
  const result = await adminListCampaigns({ status, limit, cursor })
  return c.json({ data: result })
})

// ─── GET /api/admin/ads/creatives/pending ─────────────────────────────────────

adminAdsRouter.get('/creatives/pending', async (c) => {
  const creatives = await adminListPendingCreatives()
  return c.json({ data: creatives })
})

// ─── POST /api/admin/ads/creatives/:id/approve ────────────────────────────────

adminAdsRouter.post('/creatives/:id/approve', async (c) => {
  const adminId  = c.get('userId')
  const creative = await approveCreative(c.req.param('id'), adminId)
  return c.json({ data: creative })
})

// ─── POST /api/admin/ads/creatives/:id/reject ─────────────────────────────────

adminAdsRouter.post(
  '/creatives/:id/reject',
  zValidator('json', z.object({ reason: z.string().min(1).max(500) })),
  async (c) => {
    const adminId  = c.get('userId')
    const { reason } = c.req.valid('json')
    const creative   = await rejectCreative(c.req.param('id'), adminId, reason)
    return c.json({ data: creative })
  }
)
