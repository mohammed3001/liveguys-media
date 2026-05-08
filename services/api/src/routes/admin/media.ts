import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { getModerationQueue, moderateAsset, ModerationAction } from '../../media/moderation.service'

export const adminMediaRouter = new Hono()
adminMediaRouter.use('*', authMiddleware)

// Admin-only guard
adminMediaRouter.use('*', async (c, next) => {
  if (c.get('userRole') !== 'admin') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Admin access required' } }, 403)
  }
  return next()
})

// GET /api/admin/media?status=manual_review&limit=50&offset=0
adminMediaRouter.get('/', async (c) => {
  const status = c.req.query('status') ?? 'manual_review'
  const limit  = Math.min(Number(c.req.query('limit')  ?? 50), 100)
  const offset = Number(c.req.query('offset') ?? 0)

  const result = await getModerationQueue({ status, limit, offset })
  return c.json({ data: result })
})

const actionSchema = z.object({
  action: z.enum(['approve', 'reject', 'manual_review']),
  reason: z.string().max(500).optional(),
})

// POST /api/admin/media/:assetId/moderate
adminMediaRouter.post('/:assetId/moderate', zValidator('json', actionSchema), async (c) => {
  const assetId = c.req.param('assetId')
  const adminId = c.get('userId')
  const { action, reason } = c.req.valid('json')

  const result = await moderateAsset({
    assetId,
    action: action as ModerationAction,
    adminId,
    reason,
  })

  return c.json({ data: result })
})
