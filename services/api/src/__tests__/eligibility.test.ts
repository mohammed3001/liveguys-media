import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkEligibility } from '../lib/eligibility.service'

// Mock the supabase client
vi.mock('../lib/supabase', () => {
  const chain = {
    select:   vi.fn().mockReturnThis(),
    eq:       vi.fn().mockReturnThis(),
    single:   vi.fn(),
  }
  return {
    supabase: {
      from: vi.fn().mockReturnValue(chain),
      _chain: chain,
    },
  }
})

import { supabase } from '../lib/supabase'

function mockUser(overrides: Partial<{
  role: string; kyc_status: string; is_active: boolean; is_frozen: boolean;
  frozen_reason: string | null; country_code: string | null
}> = {}) {
  const defaults = {
    role: 'viewer', kyc_status: 'none', is_active: true,
    is_frozen: false, frozen_reason: null, country_code: 'IQ',
  }
  const user = { ...defaults, ...overrides }
  // @ts-expect-error accessing mock internals
  const chain = supabase._chain
  chain.single.mockResolvedValueOnce({ data: user, error: null })
}

function mockFlag(enabled: boolean, regions: string[] | null = null) {
  // @ts-expect-error accessing mock internals
  const chain = supabase._chain
  chain.single.mockResolvedValueOnce({
    data: { is_enabled: enabled, allowed_regions: regions },
    error: null,
  })
}

describe('checkEligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // @ts-expect-error reset mock
    ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue(supabase._chain)
  })

  // ─── send_gift ─────────────────────────────────────────────────────────────

  it('allows send_gift for active viewer', async () => {
    mockUser({ role: 'viewer' })
    expect(await checkEligibility('u1', 'send_gift')).toEqual({ allowed: true })
  })

  it('blocks send_gift for inactive user', async () => {
    mockUser({ is_active: false })
    const r = await checkEligibility('u1', 'send_gift')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_INACTIVE')
  })

  it('blocks send_gift for frozen account', async () => {
    mockUser({ is_frozen: true, frozen_reason: 'suspicious activity' })
    const r = await checkEligibility('u1', 'send_gift')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('ACCOUNT_FROZEN')
    expect(r.reason).toBe('suspicious activity')
  })

  // ─── start_stream ──────────────────────────────────────────────────────────

  it('allows start_stream for active creator', async () => {
    mockUser({ role: 'creator' })
    expect(await checkEligibility('u1', 'start_stream')).toEqual({ allowed: true })
  })

  it('blocks start_stream for viewer', async () => {
    mockUser({ role: 'viewer' })
    const r = await checkEligibility('u1', 'start_stream')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('INSUFFICIENT_ROLE')
  })

  // ─── monetize_stream ───────────────────────────────────────────────────────

  it('allows monetize_stream for approved creator', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved' })
    expect(await checkEligibility('u1', 'monetize_stream')).toEqual({ allowed: true })
  })

  it('blocks monetize_stream for pending KYC', async () => {
    mockUser({ role: 'creator', kyc_status: 'pending' })
    const r = await checkEligibility('u1', 'monetize_stream')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('KYC_REQUIRED')
  })

  it('blocks monetize_stream for rejected KYC', async () => {
    mockUser({ role: 'creator', kyc_status: 'rejected' })
    const r = await checkEligibility('u1', 'monetize_stream')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('KYC_REQUIRED')
  })

  // ─── adult_content ─────────────────────────────────────────────────────────

  it('allows adult_content for approved creator with flag enabled', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved' })
    mockFlag(true)
    expect(await checkEligibility('u1', 'adult_content')).toEqual({ allowed: true })
  })

  it('blocks adult_content when feature flag is disabled', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved' })
    mockFlag(false)
    const r = await checkEligibility('u1', 'adult_content')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('FEATURE_DISABLED')
  })

  it('blocks adult_content when region is restricted', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved', country_code: 'SA' })
    mockFlag(true, ['US', 'GB'])
    const r = await checkEligibility('u1', 'adult_content')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('REGION_RESTRICTED')
  })

  it('allows adult_content when region is in allowed list', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved', country_code: 'US' })
    mockFlag(true, ['US', 'GB'])
    expect(await checkEligibility('u1', 'adult_content')).toEqual({ allowed: true })
  })

  // ─── request_payout ────────────────────────────────────────────────────────

  it('allows request_payout for approved creator', async () => {
    mockUser({ role: 'creator', kyc_status: 'approved' })
    expect(await checkEligibility('u1', 'request_payout')).toEqual({ allowed: true })
  })

  it('blocks request_payout for viewer', async () => {
    mockUser({ role: 'viewer', kyc_status: 'approved' })
    const r = await checkEligibility('u1', 'request_payout')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('INSUFFICIENT_ROLE')
  })

  // ─── user not found ────────────────────────────────────────────────────────

  it('returns USER_NOT_FOUND when user does not exist', async () => {
    // @ts-expect-error mock
    supabase._chain.single.mockResolvedValueOnce({ data: null, error: null })
    const r = await checkEligibility('nonexistent', 'send_gift')
    expect(r.allowed).toBe(false)
    expect(r.code).toBe('USER_NOT_FOUND')
  })
})
