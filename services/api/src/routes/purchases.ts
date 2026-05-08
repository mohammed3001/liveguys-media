import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { idempotent }         from '../lib/idempotency'
import { purchasePpv, checkPpvAccess, listPurchases } from '../monetization/ppv.service'

export const purchasesRouter = new Hono()

purchasesRouter.use('*', authMiddleware)

// ─── GET /api/purchases/ppv ───────────────────────────────────────────────────

purchasesRouter.get('/ppv', async (c) => {
  const userId    = c.get('userId')
  const purchases = await listPurchases(userId)
  return c.json({ data: purchases })
})

// ─── GET /api/purchases/ppv/check ────────────────────────────────────────────

purchasesRouter.get('/ppv/check', async (c) => {
  const userId      = c.get('userId')
  const contentId   = c.req.query('contentId')
  const contentType = c.req.query('type') as 'post' | 'session' | undefined

  if (!contentId || !contentType || !['post', 'session'].includes(contentType)) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'contentId and type (post|session) required' } }, 400)
  }

  const purchased = await checkPpvAccess(userId, contentType, contentId)
  return c.json({ data: { purchased } })
})

// ─── POST /api/purchases/ppv ──────────────────────────────────────────────────

const ppvSchema = z.object({
  contentType: z.enum(['post', 'session']),
  contentId:   z.string().uuid(),
})

purchasesRouter.post(
  '/ppv',
  requireEligibility('ppv_purchase'),
  idempotent('purchases/ppv'),
  zValidator('json', ppvSchema),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json')
    const result = await purchasePpv({ buyerId: userId, ...body })
    return c.json({ data: result }, 201)
  }
)
