import { Hono }        from 'hono'
import { z }           from 'zod'
import { zValidator }  from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { rateLimit }   from '../lib/rate-limit'
import {
  getOrCreateConversation,
  listInbox,
  listMessages,
  sendMessage,
  deleteMessage,
  markRead,
  muteConversation,
} from '../dm/dm.service'

export const dmRouter = new Hono()

dmRouter.use('*', authMiddleware)

const messageLimit = rateLimit({ limit: 30, windowMs: 60_000, keyPrefix: 'rl:dm' })

// ─── GET /api/dm ──────────────────────────────────────────────────────────────
// Inbox: all conversations for the current user, sorted by last message.

dmRouter.get('/', async (c) => {
  const userId = c.get('userId')
  const limit  = Math.min(Number(c.req.query('limit') ?? 30), 100)
  const inbox  = await listInbox(userId, limit)
  return c.json({ data: inbox })
})

// ─── POST /api/dm/conversations ───────────────────────────────────────────────
// Find or create a 1-to-1 conversation with another user.

dmRouter.post(
  '/conversations',
  requireEligibility('send_chat'),
  zValidator('json', z.object({ userId: z.string().uuid() })),
  async (c) => {
    const senderId    = c.get('userId')
    const { userId: recipientId } = c.req.valid('json')
    const result = await getOrCreateConversation(senderId, recipientId)
    return c.json({ data: result }, result.created ? 201 : 200)
  }
)

// ─── GET /api/dm/conversations/:id/messages ───────────────────────────────────
// Paginated message history (newest first).

dmRouter.get('/conversations/:id/messages', async (c) => {
  const userId         = c.get('userId')
  const conversationId = c.req.param('id')
  const limit          = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const before         = c.req.query('before') ?? undefined

  const result = await listMessages({ conversationId, userId, limit, before })
  return c.json({ data: result })
})

// ─── POST /api/dm/conversations/:id/messages ──────────────────────────────────
// Send a new message (text, image, audio, or video).

const sendSchema = z.discriminatedUnion('contentType', [
  z.object({
    contentType: z.literal('text'),
    body:        z.string().min(1).max(4000),
  }),
  z.object({
    contentType:  z.enum(['image', 'audio', 'video']),
    mediaAssetId: z.string().uuid(),
    body:         z.string().max(500).optional(),
  }),
])

dmRouter.post(
  '/conversations/:id/messages',
  messageLimit,
  requireEligibility('send_chat'),
  zValidator('json', sendSchema),
  async (c) => {
    const senderId       = c.get('userId')
    const conversationId = c.req.param('id')
    const body           = c.req.valid('json')

    const msg = await sendMessage({
      conversationId,
      senderId,
      contentType:  body.contentType,
      body:         'body' in body ? body.body : undefined,
      mediaAssetId: 'mediaAssetId' in body ? body.mediaAssetId : undefined,
    })

    return c.json({ data: msg }, 201)
  }
)

// ─── DELETE /api/dm/conversations/:id/messages/:msgId ────────────────────────
// Soft-delete a message (sender only).

dmRouter.delete('/conversations/:id/messages/:msgId', async (c) => {
  const senderId = c.get('userId')
  const messageId = c.req.param('msgId')
  await deleteMessage({ messageId, senderId })
  return c.json({ data: { success: true } })
})

// ─── POST /api/dm/conversations/:id/read ─────────────────────────────────────
// Mark all messages in a conversation as read.

dmRouter.post('/conversations/:id/read', async (c) => {
  const userId         = c.get('userId')
  const conversationId = c.req.param('id')
  await markRead(conversationId, userId)
  return c.json({ data: { success: true } })
})

// ─── PATCH /api/dm/conversations/:id/mute ────────────────────────────────────
// Mute or unmute a conversation.

dmRouter.patch(
  '/conversations/:id/mute',
  zValidator('json', z.object({ muted: z.boolean() })),
  async (c) => {
    const userId         = c.get('userId')
    const conversationId = c.req.param('id')
    const { muted }      = c.req.valid('json')
    await muteConversation(conversationId, userId, muted)
    return c.json({ data: { success: true } })
  }
)
