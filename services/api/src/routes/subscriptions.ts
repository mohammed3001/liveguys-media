import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import {
  subscribe,
  cancelSubscription,
  listSubscriptions,
  checkSubscriptionAccess,
} from '../monetization/subscription.service'

export const subscriptionsRouter = new Hono()

subscriptionsRouter.use('*', authMiddleware)

// ─── GET /api/subscriptions ───────────────────────────────────────────────────

subscriptionsRouter.get('/', async (c) => {
  const userId = c.get('userId')
  const subs   = await listSubscriptions(userId)
  return c.json({ data: subs })
})

// ─── GET /api/subscriptions/check/:creatorId ─────────────────────────────────

subscriptionsRouter.get('/check/:creatorId', async (c) => {
  const userId    = c.get('userId')
  const creatorId = c.req.param('creatorId')
  const subscribed = await checkSubscriptionAccess(userId, creatorId)
  return c.json({ data: { subscribed } })
})

// ─── POST /api/subscriptions ─────────────────────────────────────────────────

const subscribeSchema = z.object({
  creatorId: z.string().uuid(),
  tierId:    z.string().uuid(),
})

subscriptionsRouter.post(
  '/',
  requireEligibility('subscribe'),
  zValidator('json', subscribeSchema),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json')
    const sub    = await subscribe(userId, body.creatorId, body.tierId)
    return c.json({ data: sub }, 201)
  }
)

// ─── DELETE /api/subscriptions/:creatorId ────────────────────────────────────

subscriptionsRouter.delete('/:creatorId', async (c) => {
  const userId    = c.get('userId')
  const creatorId = c.req.param('creatorId')
  const sub       = await cancelSubscription(userId, creatorId)
  return c.json({ data: sub })
})
