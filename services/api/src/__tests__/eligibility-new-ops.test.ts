import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkEligibility } from '../lib/eligibility.service'

vi.mock('../lib/supabase', () => {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq:     vi.fn().mockReturnThis(),
    single: vi.fn(),
  }
  return { supabase: { from: vi.fn().mockReturnValue(chain), _chain: chain } }
})

import { supabase } from '../lib/supabase'

function mockUser(overrides: Partial<{
  role: string; kyc_status: string; is_active: boolean; is_frozen: boolean;
  frozen_reason: string | null; country_code: string | null
}> = {}) {
  const u = {
    role: 'viewer', kyc_status: 'none', is_active: true,
    is_frozen: false, frozen_reason: null, country_code: 'IQ',
    ...overrides,
  }
  // @ts-expect-error mock internals
  supabase._chain.single.mockResolvedValueOnce({ data: u, error: null })
}

beforeEach(() => {
  vi.clearAllMocks()
  // @ts-expect-error reset
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue(supabase._chain)
})

// ─── upload_media ─────────────────────────────────────────────────────────────

describe('upload_media eligibility', () => {
  it('allows an active creator to upload', async () => {
    mockUser({ role: 'creator' })
    expect(await checkEligibility('u1', 'upload_media')).toEqual({ allowed: true })
  })

  it('blocks a viewer (wrong role)', async () => {
    mockUser({ role: 'viewer' })
    const r = await checkEligibility('u1', 'upload_media')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('INSUFFICIENT_ROLE')
  })

  it('blocks a frozen creator', async () => {
    mockUser({ role: 'creator', is_frozen: true, frozen_reason: 'abuse' })
    const r = await checkEligibility('u1', 'upload_media')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
    expect(r.reason).toBe('abuse')
  })

  it('blocks an inactive creator', async () => {
    mockUser({ role: 'creator', is_active: false })
    const r = await checkEligibility('u1', 'upload_media')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_INACTIVE')
  })
})

// ─── publish_content ──────────────────────────────────────────────────────────

describe('publish_content eligibility', () => {
  it('allows an active creator to publish', async () => {
    mockUser({ role: 'creator' })
    expect(await checkEligibility('u1', 'publish_content')).toEqual({ allowed: true })
  })

  it('blocks a viewer (wrong role)', async () => {
    mockUser({ role: 'viewer' })
    const r = await checkEligibility('u1', 'publish_content')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('INSUFFICIENT_ROLE')
  })

  it('blocks a frozen creator from publishing', async () => {
    mockUser({ role: 'creator', is_frozen: true, frozen_reason: 'spam' })
    const r = await checkEligibility('u1', 'publish_content')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
    expect(r.reason).toBe('spam')
  })

  it('allows admin to publish', async () => {
    mockUser({ role: 'admin' })
    expect(await checkEligibility('u1', 'publish_content')).toEqual({ allowed: true })
  })
})

// ─── follow_user ──────────────────────────────────────────────────────────────

describe('follow_user eligibility', () => {
  it('allows an active viewer to follow', async () => {
    mockUser({ role: 'viewer' })
    expect(await checkEligibility('u1', 'follow_user')).toEqual({ allowed: true })
  })

  it('blocks a frozen account from following', async () => {
    mockUser({ role: 'viewer', is_frozen: true, frozen_reason: 'bot activity' })
    const r = await checkEligibility('u1', 'follow_user')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
  })

  it('blocks an inactive account from following', async () => {
    mockUser({ role: 'viewer', is_active: false })
    const r = await checkEligibility('u1', 'follow_user')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_INACTIVE')
  })
})

// ─── start_stream ─────────────────────────────────────────────────────────────

describe('start_stream eligibility', () => {
  it('allows an active creator to start a stream', async () => {
    mockUser({ role: 'creator' })
    expect(await checkEligibility('u1', 'start_stream')).toEqual({ allowed: true })
  })

  it('blocks a viewer (wrong role)', async () => {
    mockUser({ role: 'viewer' })
    const r = await checkEligibility('u1', 'start_stream')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('INSUFFICIENT_ROLE')
  })

  it('blocks a frozen creator from starting a stream', async () => {
    mockUser({ role: 'creator', is_frozen: true, frozen_reason: 'policy violation' })
    const r = await checkEligibility('u1', 'start_stream')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
    expect(r.reason).toBe('policy violation')
  })
})

// ─── send_chat ────────────────────────────────────────────────────────────────

describe('send_chat eligibility', () => {
  it('allows an active viewer to send chat', async () => {
    mockUser({ role: 'viewer' })
    expect(await checkEligibility('u1', 'send_chat')).toEqual({ allowed: true })
  })

  it('blocks a frozen user from sending chat', async () => {
    mockUser({ role: 'viewer', is_frozen: true, frozen_reason: 'harassment' })
    const r = await checkEligibility('u1', 'send_chat')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
    expect(r.reason).toBe('harassment')
  })

  it('blocks an inactive user from sending chat', async () => {
    mockUser({ role: 'viewer', is_active: false })
    const r = await checkEligibility('u1', 'send_chat')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_INACTIVE')
  })
})
