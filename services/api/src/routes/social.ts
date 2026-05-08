import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }      from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { rateLimit }          from '../lib/rate-limit'
import {
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  getFollowStatus,
} from '../social/social.service'

export const socialRouter = new Hono()

socialRouter.use('*', authMiddleware)

// 30 follow/unfollow actions per minute per user
const followRateLimit = rateLimit({ limit: 30, windowMs: 60_000, keyPrefix: 'rl:follow' })

// ── POST /api/social/follow ───────────────────────────────────────────────────

socialRouter.post(
  '/follow',
  followRateLimit,
  requireEligibility('follow_user'),
  zValidator('json', z.object({ followeeId: z.string().uuid() })),
  async (c) => {
    const followerId        = c.get('userId')
    const { followeeId }    = c.req.valid('json')
    const result            = await followUser(followerId, followeeId)
    return c.json({ data: result })
  },
)

// ── DELETE /api/social/follow ─────────────────────────────────────────────────

socialRouter.delete(
  '/follow',
  followRateLimit,
  zValidator('json', z.object({ followeeId: z.string().uuid() })),
  async (c) => {
    const followerId     = c.get('userId')
    const { followeeId } = c.req.valid('json')
    const result         = await unfollowUser(followerId, followeeId)
    return c.json({ data: result })
  },
)

// ── GET /api/social/followers/:userId ─────────────────────────────────────────

socialRouter.get('/followers/:userId', async (c) => {
  const userId = c.req.param('userId')
  const cursor = c.req.query('cursor') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 20), 50)

  const result = await getFollowers({ userId, cursor, limit })
  return c.json({ data: result })
})

// ── GET /api/social/following/:userId ─────────────────────────────────────────

socialRouter.get('/following/:userId', async (c) => {
  const userId = c.req.param('userId')
  const cursor = c.req.query('cursor') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 20), 50)

  const result = await getFollowing({ userId, cursor, limit })
  return c.json({ data: result })
})

// ── GET /api/social/status/:userId ────────────────────────────────────────────

socialRouter.get('/status/:userId', async (c) => {
  const viewerId = c.get('userId')
  const targetId = c.req.param('userId')
  const result   = await getFollowStatus(viewerId, targetId)
  return c.json({ data: result })
})
