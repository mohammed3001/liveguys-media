import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import {
  createCampaign,
  updateCampaign,
  getCampaign,
  listCampaigns,
  createCreative,
  listCreatives,
  serveAd,
} from '../ads/ad.service'

export const adsRouter = new Hono()

adsRouter.use('*', authMiddleware)

// ─── GET /api/ads/serve ───────────────────────────────────────────────────────
// Public-ish: serve an ad for given placement. Auth optional — userId used for targeting.

adsRouter.get('/serve', async (c) => {
  const placement   = (c.req.query('placement') ?? 'in_feed') as 'in_feed' | 'banner' | 'overlay'
  const contextType = (c.req.query('contextType') ?? undefined) as 'feed' | 'profile' | 'session' | undefined
  const contextId   = c.req.query('contextId') ?? undefined
  const userId      = c.get('userId') as string | undefined

  const result = await serveAd({ placement, userId, contextType, contextId })
  if (!result) return c.json({ data: null })
  return c.json({ data: result.creative })
})

// ─── GET /api/ads/campaigns ───────────────────────────────────────────────────

adsRouter.get('/campaigns', async (c) => {
  const userId   = c.get('userId')
  const campaigns = await listCampaigns(userId)
  return c.json({ data: campaigns })
})

// ─── POST /api/ads/campaigns ──────────────────────────────────────────────────

const campaignSchema = z.object({
  name:                z.string().min(1).max(200),
  budgetCredits:       z.number().int().positive(),
  dailyBudgetCredits:  z.number().int().positive().optional(),
  startsAt:            z.string().datetime().optional(),
  endsAt:              z.string().datetime().optional(),
  targeting:           z.record(z.unknown()).optional(),
})

adsRouter.post(
  '/campaigns',
  zValidator('json', campaignSchema),
  async (c) => {
    const userId   = c.get('userId')
    const body     = c.req.valid('json')
    const campaign = await createCampaign({ advertiserId: userId, ...body })
    return c.json({ data: campaign }, 201)
  }
)

// ─── GET /api/ads/campaigns/:id ───────────────────────────────────────────────

adsRouter.get('/campaigns/:id', async (c) => {
  const userId   = c.get('userId')
  const campaign = await getCampaign(c.req.param('id'), userId)
  return c.json({ data: campaign })
})

// ─── PATCH /api/ads/campaigns/:id ────────────────────────────────────────────

const updateCampaignSchema = z.object({
  name:               z.string().min(1).max(200).optional(),
  status:             z.enum(['draft', 'active', 'paused', 'ended']).optional(),
  startsAt:           z.string().datetime().optional(),
  endsAt:             z.string().datetime().optional(),
  dailyBudgetCredits: z.number().int().positive().optional(),
  targeting:          z.record(z.unknown()).optional(),
})

adsRouter.patch(
  '/campaigns/:id',
  zValidator('json', updateCampaignSchema),
  async (c) => {
    const userId   = c.get('userId')
    const body     = c.req.valid('json')
    const campaign = await updateCampaign(c.req.param('id'), userId, body)
    return c.json({ data: campaign })
  }
)

// ─── GET /api/ads/campaigns/:id/creatives ─────────────────────────────────────

adsRouter.get('/campaigns/:id/creatives', async (c) => {
  const userId    = c.get('userId')
  const creatives = await listCreatives(c.req.param('id'), userId)
  return c.json({ data: creatives })
})

// ─── POST /api/ads/campaigns/:id/creatives ────────────────────────────────────

const creativeSchema = z.object({
  title:     z.string().min(1).max(100),
  ctaText:   z.string().min(1).max(30),
  imageUrl:  z.string().url(),
  clickUrl:  z.string().url(),
  placement: z.enum(['in_feed', 'banner', 'overlay']),
})

adsRouter.post(
  '/campaigns/:id/creatives',
  zValidator('json', creativeSchema),
  async (c) => {
    const userId   = c.get('userId')
    const body     = c.req.valid('json')
    const creative = await createCreative({ campaignId: c.req.param('id'), advertiserId: userId, ...body })
    return c.json({ data: creative }, 201)
  }
)
