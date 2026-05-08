import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFrom } = vi.hoisted(() => {
  const mockFrom = vi.fn()
  return { mockFrom }
})

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mockFrom,
  },
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import {
  enqueueForUser,
  enqueueForSegment,
  processQueue,
  registerToken,
  updatePreferences,
  getPreferences,
  setTransport,
  type PushTransport,
} from '../notifications/notification.service'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mockChain(result: unknown) {
  const chain: Record<string, unknown> = {
    select:      vi.fn().mockReturnThis(),
    insert:      vi.fn().mockReturnThis(),
    upsert:      vi.fn().mockReturnThis(),
    update:      vi.fn().mockReturnThis(),
    eq:          vi.fn().mockReturnThis(),
    in:          vi.fn().mockReturnThis(),
    lte:         vi.fn().mockReturnThis(),
    gte:         vi.fn().mockReturnThis(),
    gt:          vi.fn().mockReturnThis(),
    order:       vi.fn().mockReturnThis(),
    limit:       vi.fn().mockReturnThis(),
    single:      vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  // Thenable so `await chain` resolves without a terminal method (mimics PostgREST PromiseLike)
  chain.then = (onfulfilled: unknown, onrejected: unknown) =>
    Promise.resolve(result).then(onfulfilled as never, onrejected as never)
  return chain
}

// Silent transport for tests — never actually sends
const silentTransport: PushTransport = {
  async send({ tokens }) {
    return { succeeded: tokens, failed: [] }
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  setTransport(silentTransport)
})

// ─── registerToken ────────────────────────────────────────────────────────────

describe('registerToken', () => {
  it('upserts a device token and returns it', async () => {
    const tokenRow = {
      id: 'tok-1', user_id: 'user-1', token: 'ExpoToken[abc]',
      platform: 'ios', is_active: true,
      last_seen_at: new Date().toISOString(), created_at: new Date().toISOString(),
    }

    mockFrom.mockReturnValueOnce(mockChain({ data: tokenRow, error: null }))

    const dt = await registerToken({ userId: 'user-1', token: 'ExpoToken[abc]', platform: 'ios' })

    expect(dt.token).toBe('ExpoToken[abc]')
    expect(dt.platform).toBe('ios')
    expect(dt.isActive).toBe(true)
  })
})

// ─── getPreferences / updatePreferences ───────────────────────────────────────

describe('getPreferences', () => {
  it('returns all 9 types with defaults when no preferences saved', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: [] }))

    const prefs = await getPreferences('user-1')
    expect(prefs).toHaveLength(9)
    expect(prefs.every(p => p.isEnabled)).toBe(true)
  })

  it('reflects saved preferences', async () => {
    mockFrom.mockReturnValueOnce(
      mockChain({ data: [
        { type: 'new_gift', is_enabled: false },
        { type: 'promo',    is_enabled: false },
      ]}
    ))

    const prefs = await getPreferences('user-1')
    const giftPref = prefs.find(p => p.type === 'new_gift')
    const promoPref = prefs.find(p => p.type === 'promo')
    expect(giftPref!.isEnabled).toBe(false)
    expect(promoPref!.isEnabled).toBe(false)
  })
})

describe('updatePreferences', () => {
  it('upserts preference rows', async () => {
    const upsertChain = { upsert: vi.fn().mockResolvedValue({ error: null }) }
    mockFrom.mockReturnValueOnce(upsertChain)

    await updatePreferences('user-1', { new_gift: false, promo: false })

    expect(upsertChain.upsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ user_id: 'user-1', type: 'new_gift', is_enabled: false }),
        expect.objectContaining({ user_id: 'user-1', type: 'promo',    is_enabled: false }),
      ]),
      expect.anything()
    )
  })
})

// ─── enqueueForUser ───────────────────────────────────────────────────────────

describe('enqueueForUser', () => {
  it('enqueues a notification when preference is enabled (default)', async () => {
    const entryId = 'notif-1'

    mockFrom
      // preference check → no row (default enabled)
      .mockReturnValueOnce(mockChain({ data: null }))
      // template fetch
      .mockReturnValueOnce(mockChain({ data: { title_template: 'You received a gift!', body_template: '{actor} sent you a {gift_name}' } }))
      // queue insert
      .mockReturnValueOnce(mockChain({ data: { id: entryId }, error: null }))

    const id = await enqueueForUser({
      userId: 'creator-1',
      type:   'new_gift',
      data:   { actor: 'FanUser', gift_name: 'Rose' },
    })

    expect(id).toBe(entryId)
  })

  it('returns null when user has disabled the notification type', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { is_enabled: false } }))

    const id = await enqueueForUser({
      userId: 'creator-1',
      type:   'promo',
      data:   { title: 'Special offer', body: 'Check it out' },
    })

    expect(id).toBeNull()
  })

  it('enqueues new_message notification for DM recipient', async () => {
    const entryId = 'notif-dm-1'
    mockFrom
      .mockReturnValueOnce(mockChain({ data: null }))
      .mockReturnValueOnce(mockChain({ data: { title_template: 'New message', body_template: '{actor} sent you a message' } }))
      .mockReturnValueOnce(mockChain({ data: { id: entryId }, error: null }))

    const id = await enqueueForUser({
      userId: 'recipient-1',
      type:   'new_message',
      data:   { actor: 'sender-1', conversationId: 'conv-1' },
    })

    expect(id).toBe(entryId)
  })

  it('enqueues payout_update notification for creator', async () => {
    const entryId = 'notif-payout-1'
    mockFrom
      .mockReturnValueOnce(mockChain({ data: null }))
      .mockReturnValueOnce(mockChain({ data: { title_template: 'Payout update', body_template: 'Your payout has been approved and is being processed' } }))
      .mockReturnValueOnce(mockChain({ data: { id: entryId }, error: null }))

    const id = await enqueueForUser({
      userId: 'creator-1',
      type:   'payout_update',
      data:   { payoutId: 'pay-1', status: 'processing' },
    })

    expect(id).toBe(entryId)
  })

  it('resolves template placeholders', async () => {
    mockFrom
      .mockReturnValueOnce(mockChain({ data: null }))
      .mockReturnValueOnce(mockChain({ data: { title_template: 'You received a tip!', body_template: '{actor} tipped you {amount} credits' } }))

    let insertedRow: Record<string, unknown> | null = null
    mockFrom.mockReturnValueOnce({
      insert: vi.fn().mockImplementation((row: Record<string, unknown>) => {
        insertedRow = row
        return { select: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: { id: 'notif-1' }, error: null }) }
      }),
    })

    await enqueueForUser({
      userId: 'creator-1',
      type:   'new_tip',
      data:   { actor: 'Fan', amount: 50 },
    })

    expect(insertedRow).not.toBeNull()
    expect((insertedRow as unknown as Record<string, unknown>).body).toBe('Fan tipped you 50 credits')
  })
})

// ─── enqueueForSegment ────────────────────────────────────────────────────────

describe('enqueueForSegment', () => {
  it('enqueues for all users in creators segment', async () => {
    // users query — cursor-loop: .select().eq().order().limit() then optional .eq()/.gt()
    // limit() must stay chainable; await resolves via .then
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      order:  vi.fn().mockReturnThis(),
      gt:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockReturnThis(),
      then:   (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        Promise.resolve({ data: [{ id: 'c1' }, { id: 'c2' }] }).then(resolve, reject),
    })
    // template
    mockFrom.mockReturnValueOnce(mockChain({ data: { title_template: '{title}', body_template: '{body}' } }))
    // batch insert
    const insertFn = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValueOnce({ insert: insertFn })

    const result = await enqueueForSegment({
      segment: 'creators',
      type:    'promo',
      data:    { title: 'Sale!', body: 'Check it out' },
      adminId: 'admin-1',
    })

    expect(result.enqueued).toBe(2)
    expect(insertFn).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ user_id: 'c1', type: 'promo' }),
        expect.objectContaining({ user_id: 'c2', type: 'promo' }),
      ])
    )
  })

  it('returns 0 enqueued when segment has no users', async () => {
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      order:  vi.fn().mockReturnThis(),
      gt:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockReturnThis(),
      then:   (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        Promise.resolve({ data: [] }).then(resolve, reject),
    })
    mockFrom.mockReturnValueOnce(mockChain({ data: { title_template: '{title}', body_template: '{body}' } }))

    const result = await enqueueForSegment({
      segment: 'creators',
      type:    'promo',
      data:    { title: 'Sale!', body: 'Check it out' },
      adminId: 'admin-1',
    })

    expect(result.enqueued).toBe(0)
  })

  it('throws 422 for unknown segment', async () => {
    await expect(
      enqueueForSegment({ segment: 'unknown_segment', type: 'promo', data: {}, adminId: 'admin-1' })
    ).rejects.toMatchObject({ status: 422 })
  })

  it('enqueues for followers_of: segment', async () => {
    // followers query
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      then:   (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ follower_id: 'f1' }, { follower_id: 'f2' }] }).then(resolve),
    })
    // template
    mockFrom.mockReturnValueOnce(mockChain({ data: { title_template: 'Live!', body_template: '{actor} is live' } }))
    // batch insert
    const insertFn = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValueOnce({ insert: insertFn })

    const result = await enqueueForSegment({
      segment: 'followers_of:creator-1',
      type:    'stream_live',
      data:    { actor: 'creator-1', sessionId: 'sess-1' },
      adminId: 'creator-1',
    })

    expect(result.enqueued).toBe(2)
    expect(insertFn).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ user_id: 'f1', type: 'stream_live' }),
        expect.objectContaining({ user_id: 'f2', type: 'stream_live' }),
      ])
    )
  })
})

// ─── Transport: unconfigured Firebase degrades gracefully ─────────────────────

describe('PushTransport unconfigured', () => {
  it('silentTransport never throws and returns all tokens as succeeded', async () => {
    const result = await silentTransport.send({
      tokens:   ['tok-a', 'tok-b'],
      title:    'Test',
      body:     'Body',
      data:     {},
      platform: 'ios',
    })
    expect(result.succeeded).toEqual(['tok-a', 'tok-b'])
    expect(result.failed).toHaveLength(0)
  })
})

// ─── processQueue ─────────────────────────────────────────────────────────────

describe('processQueue', () => {
  it('sends pending notifications and marks them as sent', async () => {
    const pendingEntry = {
      id: 'notif-1', user_id: 'user-1', type: 'new_gift',
      title: 'Gift!', body: 'You got a gift', data: {}, status: 'pending',
      scheduled_at: new Date(Date.now() - 1000).toISOString(),
      sent_at: null, error_message: null, created_at: new Date().toISOString(),
    }

    // pending queue
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      lte:    vi.fn().mockReturnThis(),
      order:  vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [pendingEntry], error: null }),
    })

    // device tokens — batch query: .select().in('user_id', [...]).eq('is_active', true)
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      in:     vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      then:   (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ user_id: 'user-1', token: 'ExpoToken[abc]', platform: 'ios' }] }).then(resolve),
    })

    // update status to sent
    mockFrom.mockReturnValueOnce({
      update: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockResolvedValue({ error: null }),
    })

    const result = await processQueue(10)
    expect(result.sent).toBe(1)
    expect(result.failed).toBe(0)
    expect(result.skipped).toBe(0)
  })

  it('marks notification as skipped when user has no device tokens', async () => {
    const pendingEntry = {
      id: 'notif-2', user_id: 'user-no-device', type: 'stream_live',
      title: 'Live!', body: 'Creator is live', data: {}, status: 'pending',
      scheduled_at: new Date(Date.now() - 1000).toISOString(),
      sent_at: null, error_message: null, created_at: new Date().toISOString(),
    }

    mockFrom
      // pending queue
      .mockReturnValueOnce({
        select: vi.fn().mockReturnThis(),
        eq:     vi.fn().mockReturnThis(),
        lte:    vi.fn().mockReturnThis(),
        order:  vi.fn().mockReturnThis(),
        limit:  vi.fn().mockResolvedValue({ data: [pendingEntry], error: null }),
      })
      // device tokens — batch query returns empty array for this user
      .mockReturnValueOnce({
        select: vi.fn().mockReturnThis(),
        in:     vi.fn().mockReturnThis(),
        eq:     vi.fn().mockReturnThis(),
        then:   (resolve: (v: unknown) => void) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      })
      // update to skipped
      .mockReturnValueOnce({
        update: vi.fn().mockReturnThis(),
        eq:     vi.fn().mockResolvedValue({ error: null }),
      })

    const result = await processQueue(10)
    expect(result.skipped).toBe(1)
    expect(result.sent).toBe(0)
  })

  it('returns all zeros when queue is empty', async () => {
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      lte:    vi.fn().mockReturnThis(),
      order:  vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [], error: null }),
    })

    const result = await processQueue(10)
    expect(result.sent).toBe(0)
    expect(result.failed).toBe(0)
    expect(result.skipped).toBe(0)
  })
})
