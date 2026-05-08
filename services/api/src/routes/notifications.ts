import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import {
  registerToken,
  deactivateToken,
  getPreferences,
  updatePreferences,
  listNotifications,
  processQueue,
  type NotificationType,
} from '../notifications/notification.service'

export const notificationsRouter = new Hono()

notificationsRouter.use('*', authMiddleware)

// ─── POST /api/notifications/tokens ──────────────────────────────────────────

notificationsRouter.post(
  '/tokens',
  zValidator('json', z.object({
    token:    z.string().min(1),
    platform: z.enum(['ios', 'android', 'web']),
  })),
  async (c) => {
    const userId = c.get('userId')
    const { token, platform } = c.req.valid('json')
    const dt = await registerToken({ userId, token, platform })
    return c.json({ data: dt }, 201)
  }
)

// ─── DELETE /api/notifications/tokens/:id ────────────────────────────────────

notificationsRouter.delete('/tokens/:id', async (c) => {
  const userId = c.get('userId')
  await deactivateToken(userId, c.req.param('id'))
  return c.json({ data: { success: true } })
})

// ─── GET /api/notifications/preferences ──────────────────────────────────────

notificationsRouter.get('/preferences', async (c) => {
  const userId = c.get('userId')
  const prefs  = await getPreferences(userId)
  return c.json({ data: prefs })
})

// ─── PATCH /api/notifications/preferences ────────────────────────────────────

const VALID_TYPES = [
  'new_subscriber', 'new_gift', 'new_tip', 'new_comment',
  'new_message', 'stream_live', 'event_reminder', 'payout_update', 'promo',
] as const

notificationsRouter.patch(
  '/preferences',
  zValidator('json', z.record(z.enum(VALID_TYPES), z.boolean())),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json') as Partial<Record<NotificationType, boolean>>
    await updatePreferences(userId, body)
    return c.json({ data: { success: true } })
  }
)

// ─── GET /api/notifications ───────────────────────────────────────────────────

notificationsRouter.get('/', async (c) => {
  const userId = c.get('userId')
  const limit  = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const items  = await listNotifications(userId, limit)
  return c.json({ data: items })
})

// ─── POST /api/notifications/process ─────────────────────────────────────────
// Internal worker trigger — restricted to service-level callers via a shared secret.
// In production this is called by a cron job, not by users.

notificationsRouter.post('/process', async (c) => {
  const secret = c.req.header('x-worker-secret')
  if (!secret || secret !== process.env.WORKER_SECRET) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Invalid worker secret' } }, 403)
  }
  const limit  = Math.min(Number(c.req.query('limit') ?? 100), 500)
  const result = await processQueue(limit)
  return c.json({ data: result })
})
