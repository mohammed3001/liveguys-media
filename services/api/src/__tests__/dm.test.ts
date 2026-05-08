import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, mockFrom, mockRpc, passThrough, passThroughFactory } = vi.hoisted(() => {
  const passThrough        = vi.fn(async (_c: unknown, next: () => Promise<void>) => { await next() })
  const passThroughFactory = vi.fn(() => passThrough)
  return {
    chainSingle:      vi.fn(),
    mockFrom:         vi.fn(),
    mockRpc:          vi.fn(),
    passThrough,
    passThroughFactory,
  }
})

const chain: Record<string, ReturnType<typeof vi.fn>> = {
  select:      vi.fn(),
  eq:          vi.fn(),
  neq:         vi.fn(),
  in:          vi.fn(),
  insert:      vi.fn(),
  update:      vi.fn(),
  upsert:      vi.fn(),
  order:       vi.fn(),
  limit:       vi.fn(),
  lt:          vi.fn(),
  gt:          vi.fn(),
  single:      chainSingle,
  maybeSingle: vi.fn(),
}

function resetChain() {
  for (const key of ['select', 'eq', 'neq', 'in', 'insert', 'update', 'upsert', 'order', 'limit', 'lt', 'gt']) {
    chain[key]!.mockReset().mockReturnThis()
  }
  chainSingle.mockReset()
  chain.maybeSingle!.mockReset()
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom, rpc: mockRpc },
}))

// Fixed UUIDs so Zod .uuid() passes for all route inputs
const ALICE_ID = '00000000-0000-0000-0000-000000000001'
const BOB_ID   = '00000000-0000-0000-0000-000000000002'

vi.mock('../middleware/auth', () => ({
  authMiddleware: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId',   ALICE_ID)
    c.set('userRole', 'viewer')
    c.set('userCountry', 'IQ')
    await next()
  }),
}))

vi.mock('../middleware/guards', () => ({
  requireAdmin:           passThrough,
  requireEligibility:     passThroughFactory,
  requireGatewaySupports: passThroughFactory,
  requireRole:            passThroughFactory,
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import app from '../app'

describe('DM endpoints', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
  })

  // ── GET /api/dm (inbox) ───────────────────────────────────────────────────

  describe('GET /api/dm', () => {
    it('returns empty inbox when user has no conversations', async () => {
      chain.limit!.mockResolvedValueOnce({ data: [], error: null })

      const res = await app.request('/api/dm', {
        headers: { Authorization: 'Bearer token' },
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: unknown[] }
      expect(Array.isArray(body.data)).toBe(true)
      expect(body.data).toHaveLength(0)
    })
  })

  // ── POST /api/dm/conversations ────────────────────────────────────────────

  describe('POST /api/dm/conversations', () => {
    it('returns 422 when trying to DM yourself', async () => {
      const res = await app.request('/api/dm/conversations', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId: ALICE_ID }), // same UUID as authenticated user
      })

      expect(res.status).toBe(422)
    })

    it('creates a new conversation with another user', async () => {
      // Other user exists + active
      chainSingle.mockResolvedValueOnce({ data: { id: BOB_ID, is_active: true }, error: null })
      // RPC returns conversation id
      mockRpc.mockResolvedValueOnce({ data: 'conv-001', error: null })

      const res = await app.request('/api/dm/conversations', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId: BOB_ID }),
      })

      expect(res.status).toBeLessThan(300)
      const body = await res.json() as { data: { conversationId: string } }
      expect(body.data.conversationId).toBe('conv-001')
    })

    it('returns 400 for invalid UUID', async () => {
      const res = await app.request('/api/dm/conversations', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId: 'not-a-uuid' }),
      })

      expect(res.status).toBe(400)
    })
  })

  // ── POST /api/dm/conversations/:id/messages ───────────────────────────────

  describe('POST /api/dm/conversations/:id/messages', () => {
    it('sends a text message', async () => {
      // assertParticipant check
      chainSingle.mockResolvedValueOnce({ data: { user_id: 'user-alice' }, error: null })
      // insert message
      chainSingle.mockResolvedValueOnce({
        data: {
          id:              'msg-001',
          conversation_id: 'conv-001',
          sender_id:       'user-alice',
          content_type:    'text',
          body:            'Hello!',
          media_asset_id:  null,
          is_deleted:      false,
          created_at:      '2025-01-01T00:00:00Z',
        },
        error: null,
      })

      const res = await app.request('/api/dm/conversations/conv-001/messages', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ contentType: 'text', body: 'Hello!' }),
      })

      expect(res.status).toBe(201)
      const body = await res.json() as { data: { id: string; body: string } }
      expect(body.data.body).toBe('Hello!')
    })

    it('rejects empty text body', async () => {
      const res = await app.request('/api/dm/conversations/conv-001/messages', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ contentType: 'text', body: '' }),
      })

      expect(res.status).toBe(400)
    })

    it('rejects image message without mediaAssetId', async () => {
      const res = await app.request('/api/dm/conversations/conv-001/messages', {
        method:  'POST',
        headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
        body:    JSON.stringify({ contentType: 'image' }),
      })

      expect(res.status).toBe(400)
    })
  })

  // ── POST /api/dm/conversations/:id/read ──────────────────────────────────

  describe('POST /api/dm/conversations/:id/read', () => {
    it('marks conversation as read', async () => {
      // Each from() call gets its own mock chain to prevent intermediate .eq()
      // calls from consuming queued "once" values and breaking subsequent chains.
      function makeChain(result: unknown) {
        const c: Record<string, unknown> = {
          select: vi.fn().mockReturnThis(),
          update: vi.fn().mockReturnThis(),
          upsert: vi.fn().mockReturnThis(),
          eq:     vi.fn().mockReturnThis(),
          neq:    vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue(result),
        }
        c['then'] = (res: (v: unknown) => void, rej: (e: unknown) => void) =>
          Promise.resolve(result).then(res, rej)
        return c
      }

      mockFrom
        // assertParticipant: from('conversation_participants').select().eq().eq().single()
        .mockReturnValueOnce(makeChain({ data: { user_id: ALICE_ID }, error: null }))
        // update last_read_at: from('conversation_participants').update().eq().eq()
        .mockReturnValueOnce(makeChain({ error: null }))
        // select unread: from('messages').select().eq().neq().eq() → empty
        .mockReturnValueOnce(makeChain({ data: [], error: null }))

      const res = await app.request('/api/dm/conversations/conv-001/read', {
        method:  'POST',
        headers: { Authorization: 'Bearer token' },
      })

      expect(res.status).toBe(200)
    })
  })

  // ── DELETE /api/dm/conversations/:id/messages/:msgId ─────────────────────

  describe('DELETE /api/dm/conversations/:id/messages/:msgId', () => {
    it('deletes own message', async () => {
      // from('messages').select().eq().single() — fetch the message
      const fetchChain = {
        select: vi.fn().mockReturnThis(),
        eq:     vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: { id: 'msg-001', sender_id: ALICE_ID, is_deleted: false },
          error: null,
        }),
      }
      // from('messages').update().eq() — soft-delete (thenable)
      const updateChain = {
        update: vi.fn().mockReturnThis(),
        eq:     vi.fn().mockReturnThis(),
        then:   (res: (v: unknown) => void, rej: (e: unknown) => void) =>
          Promise.resolve({ error: null }).then(res, rej),
      }
      mockFrom
        .mockReturnValueOnce(fetchChain)
        .mockReturnValueOnce(updateChain)

      const res = await app.request('/api/dm/conversations/conv-001/messages/msg-001', {
        method:  'DELETE',
        headers: { Authorization: 'Bearer token' },
      })

      expect(res.status).toBe(200)
    })

    it('returns 403 when trying to delete another user\'s message', async () => {
      chainSingle.mockResolvedValueOnce({
        data: { id: 'msg-002', sender_id: BOB_ID, is_deleted: false },
        error: null,
      })

      const res = await app.request('/api/dm/conversations/conv-001/messages/msg-002', {
        method:  'DELETE',
        headers: { Authorization: 'Bearer token' },
      })

      expect(res.status).toBe(403)
    })
  })
})
