import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { requestPayout, listPayouts, getPayout } from '../monetization/payout.service'

export const payoutsRouter = new Hono()

payoutsRouter.use('*', authMiddleware)

// ─── GET /api/payouts ─────────────────────────────────────────────────────────

payoutsRouter.get('/', async (c) => {
  const userId  = c.get('userId')
  const payouts = await listPayouts(userId)
  return c.json({ data: payouts })
})

// ─── GET /api/payouts/:id ─────────────────────────────────────────────────────

payoutsRouter.get('/:id', async (c) => {
  const userId   = c.get('userId')
  const payoutId = c.req.param('id')
  const payout   = await getPayout(payoutId, userId)
  return c.json({ data: payout })
})

// ─── POST /api/payouts ────────────────────────────────────────────────────────

const payoutSchema = z.object({
  amountUsd:   z.number().positive(),
  gatewayCode: z.string().min(1),
  currency:    z.string().length(3).default('USD'),
})

payoutsRouter.post(
  '/',
  requireEligibility('request_payout'),
  zValidator('json', payoutSchema),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json')
    const payout = await requestPayout({ creatorId: userId, ...body })
    return c.json({ data: payout }, 201)
  }
)
