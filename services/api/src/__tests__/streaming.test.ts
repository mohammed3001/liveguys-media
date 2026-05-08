import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { rpcMock, chainSingle, chainSelect, chainUpdate } = vi.hoisted(() => ({
  rpcMock:     vi.fn(),
  chainSingle: vi.fn(),
  chainSelect: vi.fn().mockReturnThis(),
  chainUpdate: vi.fn().mockReturnThis(),
}))

const chain = {
  select:  chainSelect,
  eq:      vi.fn().mockReturnThis(),
  insert:  vi.fn().mockReturnThis(),
  update:  chainUpdate,
  order:   vi.fn().mockReturnThis(),
  limit:   vi.fn().mockReturnThis(),
  single:  chainSingle,
  maybeSingle: vi.fn(),
  in:      vi.fn().mockReturnThis(),
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: vi.fn(() => chain), rpc: rpcMock },
}))

vi.mock('../streaming/livekit.service', () => ({
  createRoom:               vi.fn().mockResolvedValue(undefined),
  endRoom:                  vi.fn().mockResolvedValue(undefined),
  publicRoomName:           (id: string) => `live-${id}`,
  privateRoomName:          (id: string) => `live-${id}-pvt`,
  generateCreatorToken:     vi.fn().mockResolvedValue('creator-token'),
  generateViewerToken:      vi.fn().mockResolvedValue('viewer-token'),
  generatePrivateRoomToken: vi.fn().mockResolvedValue('private-token'),
  livekitWsUrl:             vi.fn().mockReturnValue('wss://test.livekit.cloud'),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import { supabase }     from '../lib/supabase'
import { audit }        from '../lib/audit.service'
import { createRoom, endRoom, generatePrivateRoomToken } from '../streaming/livekit.service'
import {
  createSession,
  startSession,
  endSession,
} from '../streaming/session.service'
import { sendGift }             from '../streaming/gift.service'
import { requestPrivateAccess } from '../streaming/private-room.service'
import { sendMessage, hideMessage } from '../streaming/chat.service'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resetChain() {
  // vi.resetAllMocks resets implementations AND call history, clearing the
  // mockResolvedValueOnce queue between tests so values don't contaminate each other.
  vi.resetAllMocks()
  chain.eq.mockReturnThis()
  chain.order.mockReturnThis()
  chain.limit.mockReturnThis()
  chain.insert.mockReturnThis()
  chainSelect.mockReturnThis()
  chainUpdate.mockReturnThis()
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue(chain)
  // Re-apply livekit mocks reset by vi.resetAllMocks()
  vi.mocked(generatePrivateRoomToken).mockResolvedValue('private-token')
  vi.mocked(createRoom).mockResolvedValue(undefined)
  vi.mocked(endRoom).mockResolvedValue(undefined)
}

function mockSession(overrides: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    id:                        'sess-1',
    creator_id:                'creator-1',
    title:                     'Test Stream',
    // Service checks status === 'pending' before allowing startSession
    status:                    'pending',
    room_name:                 'live-sess-1',
    is_private:                false,
    private_threshold_credits: 0,
    viewer_count:              0,
    peak_viewer_count:         0,
    gift_total_credits:        0,
    started_at:                null,
    ended_at:                  null,
    created_at:                '2025-01-01T00:00:00Z',
    updated_at:                '2025-01-01T00:00:00Z',
  }
  return { ...defaults, ...overrides }
}

beforeEach(resetChain)

// ─── Session state machine ─────────────────────────────────────────────────────

describe('startSession', () => {
  it('transitions pending → live', async () => {
    const liveSession = mockSession({ status: 'live', started_at: '2025-01-01T01:00:00Z' })
    // First single() — fetch session; second single() — after update; third single() — profile lookup
    chainSingle
      .mockResolvedValueOnce({ data: mockSession({ status: 'pending' }), error: null })
      .mockResolvedValueOnce({ data: liveSession, error: null })
      .mockResolvedValueOnce({ data: { username: 'creator1', display_name: 'Creator' }, error: null })

    const result = await startSession('sess-1', 'creator-1')

    expect(result.status).toBe('live')
    expect(createRoom).toHaveBeenCalledWith('live-sess-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stream.session_started' }))
  })

  it('throws 403 when called by a non-creator', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ creator_id: 'other-creator' }), error: null })
    await expect(startSession('sess-1', 'wrong-user')).rejects.toMatchObject({ status: 403 })
    expect(createRoom).not.toHaveBeenCalled()
  })

  it('throws 422 when session is already live', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'live' }), error: null })
    await expect(startSession('sess-1', 'creator-1')).rejects.toMatchObject({ status: 422 })
    expect(createRoom).not.toHaveBeenCalled()
  })

  it('throws 422 when session is ended', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'ended' }), error: null })
    await expect(startSession('sess-1', 'creator-1')).rejects.toMatchObject({ status: 422 })
  })

  it('throws 404 when session does not exist', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: { message: 'not found' } })
    await expect(startSession('sess-1', 'creator-1')).rejects.toMatchObject({ status: 404 })
  })

  it('creates private sub-room when session is_private=true', async () => {
    const liveSession = mockSession({ status: 'live', is_private: true })
    chainSingle
      .mockResolvedValueOnce({ data: mockSession({ status: 'pending', is_private: true }), error: null })
      .mockResolvedValueOnce({ data: liveSession, error: null })
      .mockResolvedValueOnce({ data: { username: 'creator1', display_name: 'Creator' }, error: null })

    await startSession('sess-1', 'creator-1')

    expect(createRoom).toHaveBeenCalledTimes(2)
    expect(createRoom).toHaveBeenCalledWith('live-sess-1')
    expect(createRoom).toHaveBeenCalledWith('live-sess-1-pvt')
  })
})

describe('endSession', () => {
  it('transitions live → ended', async () => {
    const endedSession = mockSession({ status: 'ended', ended_at: '2025-01-01T02:00:00Z', viewer_count: 0 })
    chainSingle
      .mockResolvedValueOnce({ data: mockSession({ status: 'live' }), error: null })
      .mockResolvedValueOnce({ data: endedSession, error: null })

    const result = await endSession('sess-1', 'creator-1')

    expect(result.status).toBe('ended')
    expect(endRoom).toHaveBeenCalledWith('live-sess-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stream.session_ended' }))
  })

  it('throws 403 when called by a non-creator', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'live', creator_id: 'other' }), error: null })
    await expect(endSession('sess-1', 'wrong-user')).rejects.toMatchObject({ status: 403 })
    expect(endRoom).not.toHaveBeenCalled()
  })

  it('throws 422 when session is not live (scheduled)', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'scheduled' }), error: null })
    await expect(endSession('sess-1', 'creator-1')).rejects.toMatchObject({ status: 422 })
  })

  it('throws 422 when session is already ended', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'ended' }), error: null })
    await expect(endSession('sess-1', 'creator-1')).rejects.toMatchObject({ status: 422 })
  })
})

describe('createSession', () => {
  it('creates a public session with correct defaults', async () => {
    const row = mockSession({ title: 'My Stream' })
    chainSingle.mockResolvedValueOnce({ data: row, error: null })

    const result = await createSession({ creatorId: 'creator-1', title: 'My Stream' })

    expect(result.title).toBe('My Stream')
    expect(result.isPrivate).toBe(false)
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stream.session_created' }))
  })

  it('throws 422 when private session has no threshold set', async () => {
    await expect(
      createSession({ creatorId: 'creator-1', title: 'Private', isPrivate: true, privateThresholdCredits: 0 })
    ).rejects.toMatchObject({ status: 422 })
  })
})

// ─── Gift wallet debit ────────────────────────────────────────────────────────

describe('sendGift', () => {
  const params = { senderId: 'u1', creatorId: 'u2', sessionId: 'sess-1', giftId: 'gift-1' }

  it('returns transaction data on SUCCESS', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        status:             'SUCCESS',
        transactionId:      'tx-1',
        creditsSpent:       100,
        creatorCutCredits:  80,
        platformCutCredits: 20,
      },
      error: null,
    })

    const result = await sendGift(params)
    expect(result.transactionId).toBe('tx-1')
    expect(result.creditsSpent).toBe(100)
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stream.gift_sent' }))
  })

  it('throws 422 INSUFFICIENT_BALANCE', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'INSUFFICIENT_BALANCE' }, error: null })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
    expect(audit).not.toHaveBeenCalled()
  })

  it('throws 404 GIFT_NOT_FOUND', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'GIFT_NOT_FOUND' }, error: null })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 404, code: 'GIFT_NOT_FOUND' })
  })

  it('throws 422 GIFT_INACTIVE', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'GIFT_INACTIVE' }, error: null })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 422, code: 'GIFT_INACTIVE' })
  })

  it('throws 422 SESSION_NOT_LIVE', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'SESSION_NOT_LIVE' }, error: null })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 422, code: 'SESSION_NOT_LIVE' })
  })

  it('throws 404 SESSION_NOT_FOUND', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'SESSION_NOT_FOUND' }, error: null })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 404, code: 'SESSION_NOT_FOUND' })
  })

  it('throws 422 SELF_GIFT', async () => {
    rpcMock.mockResolvedValueOnce({ data: { status: 'SELF_GIFT' }, error: null })
    await expect(sendGift({ ...params, creatorId: params.senderId })).rejects.toMatchObject({ status: 422, code: 'SELF_GIFT' })
  })

  it('throws 500 on DB error', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'internal error' } })
    await expect(sendGift(params)).rejects.toMatchObject({ status: 500 })
  })
})

// ─── Private room threshold unlock ────────────────────────────────────────────

describe('requestPrivateAccess', () => {
  it('returns token on ACCESS_GRANTED and audits', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'ACCESS_GRANTED', error: null })
    const result = await requestPrivateAccess('sess-1', 'u1')

    expect(result.status).toBe('ACCESS_GRANTED')
    expect(result.token).toBe('private-token')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stream.private_access_granted' }))
  })

  it('returns token on ACCESS_ALREADY_GRANTED without re-auditing', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'ACCESS_ALREADY_GRANTED', error: null })
    const result = await requestPrivateAccess('sess-1', 'u1')

    expect(result.status).toBe('ACCESS_ALREADY_GRANTED')
    expect(result.token).toBe('private-token')
    expect(audit).not.toHaveBeenCalled()
  })

  it('returns progress when INSUFFICIENT_CONTRIBUTIONS', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'INSUFFICIENT_CONTRIBUTIONS', error: null })

    // Two parallel queries: private_room_access + live_sessions
    chain.maybeSingle.mockResolvedValueOnce({ data: { credits_contributed: 150 }, error: null })
    chainSingle.mockResolvedValueOnce({ data: { private_threshold_credits: 500 }, error: null })

    const result = await requestPrivateAccess('sess-1', 'u1')

    expect(result.status).toBe('INSUFFICIENT_CONTRIBUTIONS')
    expect(result.token).toBeUndefined()
    expect(result.creditsContributed).toBe(150)
    expect(result.thresholdCredits).toBe(500)
  })

  it('throws 404 on SESSION_NOT_FOUND', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'SESSION_NOT_FOUND', error: null })
    await expect(requestPrivateAccess('sess-1', 'u1')).rejects.toMatchObject({ status: 404 })
  })

  it('throws 422 on SESSION_NOT_LIVE', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'SESSION_NOT_LIVE', error: null })
    await expect(requestPrivateAccess('sess-1', 'u1')).rejects.toMatchObject({ status: 422 })
  })

  it('throws 422 when session is NOT_PRIVATE', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'NOT_PRIVATE', error: null })
    await expect(requestPrivateAccess('sess-1', 'u1')).rejects.toMatchObject({ status: 422 })
  })
})

// ─── Chat service ─────────────────────────────────────────────────────────────

describe('sendMessage', () => {
  it('throws 422 when session is ended (not live)', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'ended' }), error: null })
    await expect(sendMessage({ sessionId: 'sess-1', userId: 'u1', message: 'hi' }))
      .rejects.toMatchObject({ status: 422 })
  })

  it('throws 422 when session is scheduled (not live)', async () => {
    chainSingle.mockResolvedValueOnce({ data: mockSession({ status: 'scheduled' }), error: null })
    await expect(sendMessage({ sessionId: 'sess-1', userId: 'u1', message: 'hi' }))
      .rejects.toMatchObject({ status: 422 })
  })

  it('throws 404 when session does not exist', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: { message: 'not found' } })
    await expect(sendMessage({ sessionId: 'sess-1', userId: 'u1', message: 'hi' }))
      .rejects.toMatchObject({ status: 404 })
  })
})

describe('hideMessage', () => {
  it('throws 404 when message does not exist', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: { message: 'not found' } })
    await expect(hideMessage({ msgId: 'msg-1', sessionId: 'sess-1', hiddenBy: 'creator-1' }))
      .rejects.toMatchObject({ status: 404 })
  })

  it('throws 409 when message is already hidden', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'msg-1', is_hidden: true }, error: null })
    await expect(hideMessage({ msgId: 'msg-1', sessionId: 'sess-1', hiddenBy: 'creator-1' }))
      .rejects.toMatchObject({ status: 409 })
  })
})
