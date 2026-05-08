import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { requireRole }    from '../../middleware/guards'
import { listTiers, createTier, updateTier, deactivateTier } from '../../monetization/tier.service'

export const creatorTiersRouter = new Hono()

creatorTiersRouter.use('*', authMiddleware)

// ─── GET /api/creator/tiers/:creatorId — public, lists a creator's tiers ─────

creatorTiersRouter.get('/:creatorId', async (c) => {
  const tiers = await listTiers(c.req.param('creatorId'))
  return c.json({ data: tiers })
})

// ─── All write operations require creator or admin role ───────────────────────

creatorTiersRouter.use('/mine*', requireRole(['creator', 'admin']))

// ─── GET /api/creator/tiers/mine — own tiers ─────────────────────────────────

creatorTiersRouter.get('/mine', async (c) => {
  const userId = c.get('userId')
  const tiers  = await listTiers(userId)
  return c.json({ data: tiers })
})

// ─── POST /api/creator/tiers/mine ────────────────────────────────────────────

const createSchema = z.object({
  slug:         z.string().min(1).max(50).regex(/^[a-z0-9-]+$/),
  label:        z.string().min(1).max(100),
  priceCredits: z.number().int().min(1),
  benefits:     z.array(z.string().max(200)).max(20).default([]),
  sortOrder:    z.number().int().min(0).default(0),
})

creatorTiersRouter.post('/mine', zValidator('json', createSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')
  const tier   = await createTier({ creatorId: userId, ...body })
  return c.json({ data: tier }, 201)
})

// ─── PATCH /api/creator/tiers/mine/:id ───────────────────────────────────────

const updateSchema = createSchema.partial()

creatorTiersRouter.patch('/mine/:id', zValidator('json', updateSchema), async (c) => {
  const userId = c.get('userId')
  const tierId = c.req.param('id')
  const body   = c.req.valid('json')
  const tier   = await updateTier(tierId, userId, body)
  return c.json({ data: tier })
})

// ─── DELETE /api/creator/tiers/mine/:id — soft deactivate ────────────────────

creatorTiersRouter.delete('/mine/:id', async (c) => {
  const userId = c.get('userId')
  const tierId = c.req.param('id')
  await deactivateTier(tierId, userId)
  return c.json({ data: { success: true } })
})
