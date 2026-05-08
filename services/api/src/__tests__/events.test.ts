import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockRpc, mockFrom } = vi.hoisted(() => {
  const mockRpc  = vi.fn()
  const mockFrom = vi.fn()
  return { mockRpc, mockFrom }
})

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc:  mockRpc,
    from: mockFrom,
  },
}))

vi.mock('../lib/config', () => ({
  getPlatformConfig: vi.fn().mockResolvedValue(20),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

// ─── Imports ──────────────────────────────────────────────────────────────────

import {
  registerForEvent,
  checkEventAccess,
  cancelRegistration,
  createEvent,
  cancelEvent,
} from '../events/event.service'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mockChain(result: unknown) {
  const chain = {
    select:  vi.fn().mockReturnThis(),
    insert:  vi.fn().mockReturnThis(),
    update:  vi.fn().mockReturnThis(),
    eq:      vi.fn().mockReturnThis(),
    in:      vi.fn().mockReturnThis(),
    is:      vi.fn().mockReturnThis(),
    order:   vi.fn().mockReturnThis(),
    limit:   vi.fn().mockReturnThis(),
    single:  vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  return chain
}

beforeEach(() => {
  vi.resetAllMocks()
})

// ─── registerForEvent ─────────────────────────────────────────────────────────

describe('registerForEvent', () => {
  it('registers a user for a free event', async () => {
    const regId = 'reg-id-1'

    mockRpc.mockResolvedValueOnce({
      data: { status: 'SUCCESS', registrationId: regId, isPaid: false, priceCredits: 0, creatorCut: 0, platformCut: 0 },
      error: null,
    })

    mockFrom.mockImplementation((table: string) => {
      if (table === 'event_registrations') {
        return mockChain({ data: {
          id: regId, event_id: 'event-1', user_id: 'user-1',
          amount_credits: 0, platform_cut: 0, creator_cut: 0,
          status: 'registered', registered_at: new Date().toISOString(),
        }})
      }
      return mockChain({ data: null })
    })

    const reg = await registerForEvent('user-1', 'event-1')

    expect(mockRpc).toHaveBeenCalledWith('register_event', expect.objectContaining({
      p_user_id:  'user-1',
      p_event_id: 'event-1',
    }))
    expect(reg.status).toBe('registered')
    expect(reg.amountCredits).toBe(0)
  })

  it('registers a user for a paid event and debits credits', async () => {
    const regId = 'reg-paid-1'

    mockRpc.mockResolvedValueOnce({
      data: { status: 'SUCCESS', registrationId: regId, isPaid: true, priceCredits: 1000, creatorCut: 800, platformCut: 200 },
      error: null,
    })

    mockFrom.mockImplementation((table: string) => {
      if (table === 'event_registrations') {
        return mockChain({ data: {
          id: regId, event_id: 'event-2', user_id: 'user-1',
          amount_credits: 1000, platform_cut: 200, creator_cut: 800,
          status: 'registered', registered_at: new Date().toISOString(),
        }})
      }
      return mockChain({ data: null })
    })

    const reg = await registerForEvent('user-1', 'event-2')

    expect(reg.amountCredits).toBe(1000)
    expect(reg.creatorCut).toBe(800)
    expect(reg.platformCut).toBe(200)
  })

  it('throws 422 CAPACITY_FULL when event is full', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'CAPACITY_FULL' }, error: null })

    await expect(registerForEvent('user-1', 'event-full'))
      .rejects.toMatchObject({ status: 422, code: 'CAPACITY_FULL' })
  })

  it('throws 409 ALREADY_REGISTERED on duplicate registration', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'ALREADY_REGISTERED' }, error: null })

    await expect(registerForEvent('user-1', 'event-1'))
      .rejects.toMatchObject({ status: 409, code: 'ALREADY_REGISTERED' })
  })

  it('throws 422 INSUFFICIENT_BALANCE for paid event with no credits', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'INSUFFICIENT_BALANCE' }, error: null })

    await expect(registerForEvent('user-broke', 'event-paid'))
      .rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
  })

  it('throws 422 SELF_REGISTER when creator tries to register for own event', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'SELF_REGISTER' }, error: null })

    await expect(registerForEvent('creator-1', 'event-1'))
      .rejects.toMatchObject({ status: 422, code: 'SELF_REGISTER' })
  })

  it('throws 404 when event not found', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'EVENT_NOT_FOUND' }, error: null })

    await expect(registerForEvent('user-1', 'missing-event'))
      .rejects.toMatchObject({ status: 404 })
  })

  it('throws 422 EVENT_NOT_PUBLISHED for draft events', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'EVENT_NOT_PUBLISHED' }, error: null })

    await expect(registerForEvent('user-1', 'draft-event'))
      .rejects.toMatchObject({ status: 422, code: 'EVENT_NOT_PUBLISHED' })
  })
})

// ─── checkEventAccess ─────────────────────────────────────────────────────────

describe('checkEventAccess', () => {
  it('returns true for creator of the event', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { is_paid: true, creator_id: 'creator-1' } }))

    const hasAccess = await checkEventAccess('creator-1', 'event-1')
    expect(hasAccess).toBe(true)
  })

  it('returns true for free events without registration check', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { is_paid: false, creator_id: 'creator-1' } }))

    const hasAccess = await checkEventAccess('other-user', 'free-event')
    expect(hasAccess).toBe(true)
  })

  it('returns true for paid event when registration exists', async () => {
    mockFrom
      .mockReturnValueOnce(mockChain({ data: { is_paid: true, creator_id: 'creator-1' } }))
      .mockReturnValueOnce(mockChain({ data: { id: 'reg-1' } }))

    const hasAccess = await checkEventAccess('user-1', 'paid-event')
    expect(hasAccess).toBe(true)
  })

  it('returns false for paid event when no registration', async () => {
    mockFrom
      .mockReturnValueOnce(mockChain({ data: { is_paid: true, creator_id: 'creator-1' } }))
      .mockReturnValueOnce(mockChain({ data: null }))

    const hasAccess = await checkEventAccess('user-no-reg', 'paid-event')
    expect(hasAccess).toBe(false)
  })

  it('returns false when event does not exist', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: null }))

    const hasAccess = await checkEventAccess('user-1', 'missing-event')
    expect(hasAccess).toBe(false)
  })
})

// ─── cancelRegistration ───────────────────────────────────────────────────────

describe('cancelRegistration', () => {
  it('cancels an active registration', async () => {
    const regRow = { id: 'reg-1', event_id: 'event-1', user_id: 'user-1', amount_credits: 0, platform_cut: 0, creator_cut: 0, status: 'registered', registered_at: new Date().toISOString() }
    const updatedRow = { ...regRow, status: 'cancelled' }

    mockFrom
      .mockReturnValueOnce(mockChain({ data: regRow }))                    // SELECT existing
      .mockReturnValueOnce(mockChain({ data: updatedRow, error: null }))   // UPDATE
      .mockReturnValueOnce(mockChain({ data: null, error: null }))         // best-effort decrement

    const result = await cancelRegistration('user-1', 'event-1')
    expect(result.status).toBe('cancelled')
  })

  it('throws 409 when registration is already cancelled', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { id: 'reg-1', status: 'cancelled' } }))

    await expect(cancelRegistration('user-1', 'event-1'))
      .rejects.toMatchObject({ status: 409 })
  })

  it('throws 404 when registration does not exist', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: null }))

    await expect(cancelRegistration('user-1', 'missing-event'))
      .rejects.toMatchObject({ status: 404 })
  })
})

// ─── createEvent ─────────────────────────────────────────────────────────────

describe('createEvent', () => {
  it('creates a free event', async () => {
    const eventRow = {
      id: 'ev-1', creator_id: 'creator-1', title: 'My Event', description: null,
      starts_at: '2026-06-01T18:00:00Z', ends_at: null, is_paid: false,
      price_credits: null, capacity: null, registered_count: 0,
      live_session_id: null, cover_image_url: null, status: 'draft',
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }

    mockFrom.mockReturnValueOnce(mockChain({ data: eventRow, error: null }))

    const event = await createEvent({
      creatorId: 'creator-1',
      title:     'My Event',
      startsAt:  '2026-06-01T18:00:00Z',
      isPaid:    false,
    })

    expect(event.title).toBe('My Event')
    expect(event.status).toBe('draft')
    expect(event.isPaid).toBe(false)
  })

  it('throws 422 when creating paid event without price', async () => {
    await expect(createEvent({
      creatorId: 'creator-1',
      title:     'Paid Event',
      startsAt:  '2026-06-01T18:00:00Z',
      isPaid:    true,
    })).rejects.toMatchObject({ status: 422, code: 'PRICE_REQUIRED' })
  })
})

// ─── cancelEvent ─────────────────────────────────────────────────────────────

describe('cancelEvent', () => {
  it('allows creator to cancel their own event', async () => {
    const eventRow = { id: 'ev-1', status: 'published', creator_id: 'creator-1' }
    const updatedRow = {
      id: 'ev-1', creator_id: 'creator-1', title: 'T', description: null, starts_at: '2026-01-01T00:00:00Z',
      ends_at: null, is_paid: false, price_credits: null, capacity: null, registered_count: 0,
      live_session_id: null, cover_image_url: null, status: 'cancelled',
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }

    mockFrom
      .mockReturnValueOnce(mockChain({ data: eventRow }))
      .mockReturnValueOnce(mockChain({ data: updatedRow, error: null }))

    const result = await cancelEvent('ev-1', 'creator-1', false)
    expect(result.status).toBe('cancelled')
  })

  it('throws 403 when non-creator non-admin tries to cancel', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { id: 'ev-1', status: 'published', creator_id: 'creator-1' } }))

    await expect(cancelEvent('ev-1', 'other-user', false))
      .rejects.toMatchObject({ status: 403 })
  })

  it('throws 409 when event is already cancelled', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: { id: 'ev-1', status: 'cancelled', creator_id: 'creator-1' } }))

    await expect(cancelEvent('ev-1', 'creator-1', false))
      .rejects.toMatchObject({ status: 409 })
  })
})
