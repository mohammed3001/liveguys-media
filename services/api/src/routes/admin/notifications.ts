import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { enqueueForSegment, type NotificationType } from '../../notifications/notification.service'

export const adminNotificationsRouter = new Hono()

adminNotificationsRouter.use('*', authMiddleware, requireAdmin)

// ─── POST /api/admin/notifications/broadcast ─────────────────────────────────

const broadcastSchema = z.object({
  segment:     z.string().min(1),
  title:       z.string().min(1).max(200),
  body:        z.string().min(1).max(500),
  scheduledAt: z.string().datetime().optional(),
})

adminNotificationsRouter.post(
  '/broadcast',
  zValidator('json', broadcastSchema),
  async (c) => {
    const adminId = c.get('userId')
    const { segment, title, body, scheduledAt } = c.req.valid('json')

    const result = await enqueueForSegment({
      segment,
      type:        'promo' as NotificationType,
      data:        { title, body },
      adminId,
      scheduledAt,
    })

    return c.json({ data: result }, 201)
  }
)
