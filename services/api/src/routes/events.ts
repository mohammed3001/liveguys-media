import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import {
  createEvent,
  updateEvent,
  cancelEvent,
  getEvent,
  listEvents,
  registerForEvent,
  cancelRegistration,
  checkEventAccess,
  listRegistrations,
} from '../events/event.service'

export const eventsRouter = new Hono()

eventsRouter.use('*', authMiddleware)

// ─── GET /api/events ──────────────────────────────────────────────────────────

eventsRouter.get('/', async (c) => {
  const cursor    = c.req.query('cursor') ?? undefined
  const limit     = Math.min(Number(c.req.query('limit') ?? 20), 100)
  const creatorId = c.req.query('creatorId') ?? undefined
  const result    = await listEvents({ cursor, limit, creatorId })
  return c.json({ data: result })
})

// ─── POST /api/events ─────────────────────────────────────────────────────────

const createSchema = z.object({
  title:          z.string().min(3).max(200),
  description:    z.string().max(2000).optional(),
  startsAt:       z.string().datetime(),
  endsAt:         z.string().datetime().optional(),
  isPaid:         z.boolean().default(false),
  priceCredits:   z.number().int().positive().optional(),
  capacity:       z.number().int().positive().optional(),
  liveSessionId:  z.string().uuid().optional(),
  coverImageUrl:  z.string().url().optional(),
})

eventsRouter.post(
  '/',
  requireEligibility('create_event'),
  zValidator('json', createSchema),
  async (c) => {
    const creatorId = c.get('userId')
    const body      = c.req.valid('json')
    const event     = await createEvent({ creatorId, ...body })
    return c.json({ data: event }, 201)
  }
)

// ─── GET /api/events/:id ──────────────────────────────────────────────────────

eventsRouter.get('/:id', async (c) => {
  const event = await getEvent(c.req.param('id'))
  return c.json({ data: event })
})

// ─── PATCH /api/events/:id ────────────────────────────────────────────────────

const updateSchema = z.object({
  title:          z.string().min(3).max(200).optional(),
  description:    z.string().max(2000).optional(),
  startsAt:       z.string().datetime().optional(),
  endsAt:         z.string().datetime().optional(),
  isPaid:         z.boolean().optional(),
  priceCredits:   z.number().int().positive().optional(),
  capacity:       z.number().int().positive().optional(),
  liveSessionId:  z.string().uuid().optional(),
  coverImageUrl:  z.string().url().optional(),
  status:         z.enum(['draft', 'published', 'cancelled', 'ended']).optional(),
})

eventsRouter.patch(
  '/:id',
  zValidator('json', updateSchema),
  async (c) => {
    const userId = c.get('userId')
    const body   = c.req.valid('json')
    const event  = await updateEvent(c.req.param('id'), userId, body)
    return c.json({ data: event })
  }
)

// ─── DELETE /api/events/:id ───────────────────────────────────────────────────

eventsRouter.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const role   = c.get('userRole')
  const event  = await cancelEvent(c.req.param('id'), userId, role === 'admin')
  return c.json({ data: event })
})

// ─── POST /api/events/:id/register ───────────────────────────────────────────

eventsRouter.post(
  '/:id/register',
  requireEligibility('register_event'),
  async (c) => {
    const userId       = c.get('userId')
    const registration = await registerForEvent(userId, c.req.param('id'))
    return c.json({ data: registration }, 201)
  }
)

// ─── DELETE /api/events/:id/register ─────────────────────────────────────────

eventsRouter.delete('/:id/register', async (c) => {
  const userId       = c.get('userId')
  const registration = await cancelRegistration(userId, c.req.param('id'))
  return c.json({ data: registration })
})

// ─── GET /api/events/:id/access ──────────────────────────────────────────────

eventsRouter.get('/:id/access', async (c) => {
  const userId    = c.get('userId')
  const hasAccess = await checkEventAccess(userId, c.req.param('id'))
  return c.json({ data: { hasAccess } })
})

// ─── GET /api/events/:id/registrations ───────────────────────────────────────

eventsRouter.get('/:id/registrations', async (c) => {
  const userId = c.get('userId')
  const role   = c.get('userRole')
  const regs   = await listRegistrations(c.req.param('id'), userId, role === 'admin')
  return c.json({ data: regs })
})
