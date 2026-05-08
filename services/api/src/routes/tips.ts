import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { rateLimit }          from '../lib/rate-limit'
import { sendTip }            from '../monetization/tip.service'

export const tipsRouter = new Hono()

tipsRouter.use('*', authMiddleware)

const tipRateLimit = rateLimit({ limit: 30, windowMs: 60_000, keyPrefix: 'rl:tip' })

// ─── POST /api/tips ───────────────────────────────────────────────────────────

const tipSchema = z.object({
  creatorId:     z.string().uuid(),
  amountCredits: z.number().int().min(1),
  message:       z.string().max(200).optional(),
  postId:        z.string().uuid().optional(),
  sessionId:     z.string().uuid().optional(),
})

tipsRouter.post(
  '/',
  tipRateLimit,
  requireEligibility('tip'),
  zValidator('json', tipSchema),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json')
    const tip    = await sendTip({ senderId: userId, ...body })
    return c.json({ data: tip }, 201)
  }
)
