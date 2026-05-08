import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }      from '../middleware/auth'
import { requireEligibility }  from '../middleware/guards'
import { rateLimit }           from '../lib/rate-limit'
import {
  createSession,
  startSession,
  endSession,
  getSession,
  listLiveSessions,
} from '../streaming/session.service'
import {
  generateCreatorToken,
  generateViewerToken,
  livekitWsUrl,
} from '../streaming/livekit.service'
import {
  getGiftCatalog,
  sendGift,
  getSessionGifts,
} from '../streaming/gift.service'
import {
  sendMessage,
  getMessages,
  hideMessage,
} from '../streaming/chat.service'
import { requestPrivateAccess } from '../streaming/private-room.service'
import { checkPpvAccess }       from '../monetization/ppv.service'
import { supabase }             from '../lib/supabase'
import { audit }                from '../lib/audit.service'

export const streamingRouter = new Hono()

// All streaming routes require auth (optional auth for some public reads below)
streamingRouter.use('*', authMiddleware)

const chatRateLimit = rateLimit({ limit: 20, windowMs: 60_000, keyPrefix: 'rl:chat' })
const giftRateLimit = rateLimit({ limit: 30, windowMs: 60_000, keyPrefix: 'rl:gift' })

// ─── Gift catalog (no session needed) ─────────────────────────────────────────

// GET /api/streaming/gifts/catalog
streamingRouter.get('/gifts/catalog', async (c) => {
  const catalog = await getGiftCatalog()
  return c.json({ data: catalog })
})

// ─── Sessions ─────────────────────────────────────────────────────────────────

// GET /api/streaming/sessions/live
streamingRouter.get('/sessions/live', async (c) => {
  const cursor = c.req.query('cursor') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 20), 50)
  const result = await listLiveSessions({ cursor, limit })
  return c.json({ data: result })
})

// POST /api/streaming/sessions
const createSchema = z.object({
  title:                   z.string().min(3).max(200),
  isPrivate:               z.boolean().default(false),
  privateThresholdCredits: z.number().int().min(0).default(0),
})

streamingRouter.post(
  '/sessions',
  requireEligibility('start_stream'),
  zValidator('json', createSchema),
  async (c) => {
    const creatorId = c.get('userId')
    const body      = c.req.valid('json')
    const session   = await createSession({ creatorId, ...body })
    return c.json({ data: session }, 201)
  },
)

// GET /api/streaming/sessions/:id
streamingRouter.get('/sessions/:id', async (c) => {
  const session = await getSession(c.req.param('id'))
  return c.json({ data: session })
})

// POST /api/streaming/sessions/:id/start
streamingRouter.post('/sessions/:id/start', requireEligibility('start_stream'), async (c) => {
  const session = await startSession(c.req.param('id'), c.get('userId'))
  return c.json({ data: session })
})

// POST /api/streaming/sessions/:id/end
streamingRouter.post('/sessions/:id/end', async (c) => {
  const session = await endSession(c.req.param('id'), c.get('userId'))
  return c.json({ data: session })
})

// ─── LiveKit tokens ────────────────────────────────────────────────────────────

// GET /api/streaming/sessions/:id/token/creator
streamingRouter.get('/sessions/:id/token/creator', async (c) => {
  const sessionId = c.req.param('id')
  const userId    = c.get('userId')

  const { data: session } = await supabase
    .from('live_sessions')
    .select('creator_id, status')
    .eq('id', sessionId)
    .single()

  if (!session) return c.json({ error: { code: 'NOT_FOUND', message: 'Session not found' } }, 404)

  const s = session as Record<string, unknown>
  if (s.creator_id !== userId) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Only the session creator can get a creator token' } }, 403)
  }
  if (s.status !== 'live') {
    return c.json({ error: { code: 'SESSION_NOT_LIVE', message: 'Session is not live' } }, 422)
  }

  const token = await generateCreatorToken(sessionId, userId)
  return c.json({ data: { token, url: livekitWsUrl() } })
})

// GET /api/streaming/sessions/:id/token/viewer
streamingRouter.get('/sessions/:id/token/viewer', async (c) => {
  const sessionId = c.req.param('id')
  const userId    = c.get('userId')

  const { data: session } = await supabase
    .from('live_sessions')
    .select('status, ppv_price_credits')
    .eq('id', sessionId)
    .single()

  if (!session) return c.json({ error: { code: 'NOT_FOUND', message: 'Session not found' } }, 404)

  const s = session as Record<string, unknown>

  if (s.status !== 'live') {
    return c.json({ error: { code: 'SESSION_NOT_LIVE', message: 'Session is not live' } }, 422)
  }

  // PPV session: require purchase before issuing viewer token
  if (s.ppv_price_credits) {
    const purchased = await checkPpvAccess(userId, 'session', sessionId)
    if (!purchased) {
      return c.json({
        error: {
          code:    'PPV_REQUIRED',
          message: 'Purchase required to watch this session',
          details: [{ sessionId, priceCredits: s.ppv_price_credits }],
        },
      }, 403)
    }
  }

  const token = await generateViewerToken(sessionId, userId)

  // Increment viewer count fire-and-forget (approximate, best-effort)
  supabase.rpc('update_viewer_count', { p_session_id: sessionId, p_delta: 1 }).then(() => { /* no-op */ })

  return c.json({ data: { token, url: livekitWsUrl() } })
})

// GET /api/streaming/sessions/:id/token/private
streamingRouter.get('/sessions/:id/token/private', async (c) => {
  const sessionId = c.req.param('id')
  const userId    = c.get('userId')
  const result    = await requestPrivateAccess(sessionId, userId)

  if (result.status === 'INSUFFICIENT_CONTRIBUTIONS') {
    return c.json({
      error: {
        code:    'INSUFFICIENT_CONTRIBUTIONS',
        message: 'You have not contributed enough credits to unlock the private room',
        details: [{ creditsContributed: result.creditsContributed, thresholdCredits: result.thresholdCredits }],
      },
    }, 403)
  }

  return c.json({ data: { token: result.token, url: result.url, status: result.status } })
})

// ─── Live chat ─────────────────────────────────────────────────────────────────

// GET /api/streaming/sessions/:id/chat
streamingRouter.get('/sessions/:id/chat', async (c) => {
  const sessionId = c.req.param('id')
  const limit     = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const before    = c.req.query('before') ?? undefined
  const messages  = await getMessages({ sessionId, limit, before })
  return c.json({ data: messages })
})

// POST /api/streaming/sessions/:id/chat
streamingRouter.post('/sessions/:id/chat', chatRateLimit, requireEligibility('send_chat'), zValidator('json', z.object({
  message: z.string().min(1).max(500),
})), async (c) => {
  const sessionId = c.req.param('id')
  const userId    = c.get('userId')
  const { message } = c.req.valid('json')
  const msg = await sendMessage({ sessionId, userId, message })
  return c.json({ data: msg }, 201)
})

// DELETE /api/streaming/sessions/:id/chat/:msgId
// Allowed by: session creator OR admin
streamingRouter.delete('/sessions/:id/chat/:msgId', async (c) => {
  const sessionId = c.req.param('id')
  const msgId     = c.req.param('msgId')
  const userId    = c.get('userId')
  const role      = c.get('userRole')

  // Verify caller is creator or admin
  if (role !== 'admin') {
    const { data: session } = await supabase
      .from('live_sessions')
      .select('creator_id')
      .eq('id', sessionId)
      .single()

    if (!session || (session as Record<string, unknown>).creator_id !== userId) {
      return c.json({ error: { code: 'FORBIDDEN', message: 'Only the stream creator or admin can hide messages' } }, 403)
    }
  }

  await hideMessage({ msgId, sessionId, hiddenBy: userId })
  return c.json({ data: { success: true } })
})

// ─── Gifts ─────────────────────────────────────────────────────────────────────

// GET /api/streaming/sessions/:id/gifts
streamingRouter.get('/sessions/:id/gifts', async (c) => {
  const gifts = await getSessionGifts(c.req.param('id'))
  return c.json({ data: gifts })
})

// POST /api/streaming/sessions/:id/gifts
streamingRouter.post(
  '/sessions/:id/gifts',
  giftRateLimit,
  requireEligibility('send_gift'),
  zValidator('json', z.object({ giftId: z.string().uuid() })),
  async (c) => {
    const sessionId = c.req.param('id')
    const senderId  = c.get('userId')
    const { giftId } = c.req.valid('json')

    // Fetch the creator_id from the session
    const { data: session } = await supabase
      .from('live_sessions')
      .select('creator_id')
      .eq('id', sessionId)
      .single()

    if (!session) return c.json({ error: { code: 'NOT_FOUND', message: 'Session not found' } }, 404)

    const creatorId = (session as Record<string, unknown>).creator_id as string
    const result    = await sendGift({ senderId, creatorId, sessionId, giftId })
    return c.json({ data: result }, 201)
  },
)

// POST /api/streaming/sessions/:id/private-access
// Kept for backwards-compat; /token/private does the same with token in response.
streamingRouter.post('/sessions/:id/private-access', async (c) => {
  const result = await requestPrivateAccess(c.req.param('id'), c.get('userId'))
  if (result.status === 'INSUFFICIENT_CONTRIBUTIONS') {
    return c.json({ data: result }, 200)
  }
  return c.json({ data: result })
})

// ─── Creator moderation tools ──────────────────────────────────────────────────
// These endpoints are restricted to the session creator or an admin.

async function assertCreatorOrAdmin(
  sessionId: string,
  callerId:  string,
  callerRole: string,
): Promise<void> {
  if (callerRole === 'admin') return
  const { data: session } = await supabase
    .from('live_sessions')
    .select('creator_id')
    .eq('id', sessionId)
    .single()

  if (!session || (session as Record<string, unknown>).creator_id !== callerId) {
    throw Object.assign(new Error('Only the stream creator or admin can perform this action'), { status: 403 })
  }
}

// POST /api/streaming/sessions/:id/kick
// Removes a viewer from the session by banning their LiveKit participant identity.
streamingRouter.post(
  '/sessions/:id/kick',
  zValidator('json', z.object({
    userId: z.string().uuid(),
    reason: z.string().max(200).optional(),
  })),
  async (c) => {
    const sessionId  = c.req.param('id')
    const callerId   = c.get('userId')
    const callerRole = c.get('userRole')
    const { userId: targetUserId, reason } = c.req.valid('json')

    await assertCreatorOrAdmin(sessionId, callerId, callerRole)

    // Insert a kick record — the LiveKit server webhook or client polling detects this
    await supabase.from('stream_moderation_actions').insert({
      session_id:     sessionId,
      action:         'kick',
      target_user_id: targetUserId,
      actor_id:       callerId,
      reason:         reason ?? null,
    })

    await audit({
      action:     'stream.user_kicked' as never,
      actorType:  callerRole === 'admin' ? 'admin' : 'user',
      actorId:    callerId,
      targetType: 'live_session',
      targetId:   sessionId,
      after:      { targetUserId, reason },
    })

    return c.json({ data: { success: true, action: 'kick', targetUserId } })
  }
)

// POST /api/streaming/sessions/:id/mute
// Mutes or unmutes a viewer in the session.
streamingRouter.post(
  '/sessions/:id/mute',
  zValidator('json', z.object({
    userId: z.string().uuid(),
    muted:  z.boolean(),
  })),
  async (c) => {
    const sessionId  = c.req.param('id')
    const callerId   = c.get('userId')
    const callerRole = c.get('userRole')
    const { userId: targetUserId, muted } = c.req.valid('json')

    await assertCreatorOrAdmin(sessionId, callerId, callerRole)

    await supabase.from('stream_moderation_actions').insert({
      session_id:     sessionId,
      action:         muted ? 'mute' : 'unmute',
      target_user_id: targetUserId,
      actor_id:       callerId,
    })

    return c.json({ data: { success: true, action: muted ? 'mute' : 'unmute', targetUserId } })
  }
)

// POST /api/streaming/sessions/:id/moderators
// Assigns or revokes moderator status for a viewer.
streamingRouter.post(
  '/sessions/:id/moderators',
  zValidator('json', z.object({
    userId:  z.string().uuid(),
    isMod:   z.boolean(),
  })),
  async (c) => {
    const sessionId  = c.req.param('id')
    const callerId   = c.get('userId')
    const callerRole = c.get('userRole')
    const { userId: targetUserId, isMod } = c.req.valid('json')

    await assertCreatorOrAdmin(sessionId, callerId, callerRole)

    await supabase.from('stream_moderation_actions').insert({
      session_id:     sessionId,
      action:         isMod ? 'assign_mod' : 'revoke_mod',
      target_user_id: targetUserId,
      actor_id:       callerId,
    })

    return c.json({ data: { success: true, action: isMod ? 'assign_mod' : 'revoke_mod', targetUserId } })
  }
)

// GET /api/streaming/sessions/:id/viewers
// Returns current viewer list with contribution totals (for private room progress).
streamingRouter.get('/sessions/:id/viewers', async (c) => {
  const sessionId = c.req.param('id')
  const callerId  = c.get('userId')
  const role      = c.get('userRole')

  await assertCreatorOrAdmin(sessionId, callerId, role)

  // Sum gift credits contributed per viewer in this session
  const { data: gifters } = await supabase
    .from('gift_transactions')
    .select('sender_id, credit_total')
    .eq('session_id', sessionId)

  const contributionMap = new Map<string, number>()
  for (const g of (gifters ?? []) as Record<string, unknown>[]) {
    const id    = g.sender_id  as string
    const total = g.credit_total as number
    contributionMap.set(id, (contributionMap.get(id) ?? 0) + total)
  }

  const viewers = Array.from(contributionMap.entries()).map(([userId, credits]) => ({
    userId,
    creditsContributed: credits,
  }))

  // Sort by contribution descending (top gifters first)
  viewers.sort((a, b) => b.creditsContributed - a.creditsContributed)

  return c.json({ data: { viewers, total: viewers.length } })
})
