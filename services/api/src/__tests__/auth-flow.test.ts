import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFrom, mockRpc, mockGetUser, mockRedisGet, mockRedisSet } = vi.hoisted(() => ({
  mockFrom:    vi.fn(),
  mockRpc:     vi.fn(),
  mockGetUser: vi.fn(),
  mockRedisGet: vi.fn(),
  mockRedisSet: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mockFrom,
    rpc:  mockRpc,
    auth: { getUser: mockGetUser },
  },
}))

vi.mock('../lib/redis', () => ({
  redis: {
    get: mockRedisGet,
    set: mockRedisSet,
    del: vi.fn().mockResolvedValue(1),
  },
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

// Meilisearch and search — silent for auth tests
vi.mock('../lib/search', () => ({
  initSearchIndexes: vi.fn().mockResolvedValue(undefined),
  searchPosts:       vi.fn().mockResolvedValue({ hits: [] }),
  searchCreators:    vi.fn().mockResolvedValue({ hits: [] }),
  searchStreams:      vi.fn().mockResolvedValue({ hits: [] }),
  upsertPost:        vi.fn(),
  deletePost:        vi.fn(),
  upsertCreator:     vi.fn(),
  deleteCreator:     vi.fn(),
  upsertStream:      vi.fn(),
  deleteStream:      vi.fn(),
}))

import app from '../app'

const USER_ID = 'user-auth-test-001'

// Helper: chain for profile lookup in auth middleware
function profileChain(role: string, country: string) {
  return {
    select: vi.fn().mockReturnThis(),
    eq:     vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { role, country_code: country }, error: null }),
  }
}

function validAuthHeader() { return { Authorization: `Bearer valid-token` } }

beforeEach(() => {
  vi.resetAllMocks()
  // Default: no Redis cache (forces DB lookup)
  mockRedisGet.mockResolvedValue(null)
  mockRedisSet.mockResolvedValue('OK')
  // Default: valid user
  mockGetUser.mockResolvedValue({
    data: { user: { id: USER_ID } },
    error: null,
  })
  // Default: profile returns viewer role
  mockFrom.mockReturnValue(profileChain('viewer', 'IQ'))
})

// ─── 1. Missing / malformed auth header ──────────────────────────────────────

describe('Auth: missing or malformed token', () => {
  it('returns 401 when Authorization header is absent', async () => {
    const res = await app.request('/api/payments/wallet')
    expect(res.status).toBe(401)
    const json = await res.json() as { error: { code: string } }
    expect(json.error.code).toBe('UNAUTHORIZED')
  })

  it('returns 401 when Authorization value is not Bearer', async () => {
    const res = await app.request('/api/payments/wallet', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    })
    expect(res.status).toBe(401)
    const json = await res.json() as { error: { code: string } }
    expect(json.error.code).toBe('UNAUTHORIZED')
  })

  it('returns 401 when token is rejected by Supabase', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'invalid token' },
    })

    const res  = await app.request('/api/payments/wallet', { headers: validAuthHeader() })
    expect(res.status).toBe(401)
  })

  it('returns 401 when Supabase returns null user without error', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null })

    const res = await app.request('/api/payments/wallet', { headers: validAuthHeader() })
    expect(res.status).toBe(401)
  })
})

// ─── 2. Valid token — userId extracted correctly ──────────────────────────────

describe('Auth: valid token sets userId context', () => {
  it('passes authenticated request through and returns 200', async () => {
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { balance_credits: 250, balance_payable_usd: 0, locked_balance: 0 },
        error: null,
      }),
    })
    // wallet returns mocked data; first call is profile lookup (auth), second is wallet lookup
    mockFrom
      .mockReturnValueOnce(profileChain('viewer', 'IQ'))
      .mockReturnValueOnce({
        select: vi.fn().mockReturnThis(),
        eq:     vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: { balance_credits: 250, balance_payable_usd: 0, locked_balance: 0 },
          error: null,
        }),
      })

    const res = await app.request('/api/payments/wallet', { headers: validAuthHeader() })
    expect(res.status).toBe(200)
  })

  it('uses Redis cached role when available (skips DB profile lookup)', async () => {
    mockRedisGet.mockResolvedValueOnce(JSON.stringify({ role: 'creator', country_code: 'US' }))

    // Only one mockFrom call (wallet), not two (profile + wallet)
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { balance_credits: 500, balance_payable_usd: 10, locked_balance: 0 },
        error: null,
      }),
    })

    const res = await app.request('/api/payments/wallet', { headers: validAuthHeader() })
    expect(res.status).toBe(200)
    // Profile DB lookup should NOT have been called (Redis had the cache)
    expect(mockFrom).toHaveBeenCalledTimes(1)
  })
})

// ─── 3. Admin-only routes ─────────────────────────────────────────────────────

describe('Auth: admin-only routes require admin role', () => {
  it('returns 403 when a viewer accesses an admin-only route', async () => {
    mockFrom.mockReturnValueOnce(profileChain('viewer', 'IQ'))

    const res = await app.request('/api/admin/config', { headers: validAuthHeader() })
    expect(res.status).toBe(403)
  })

  it('returns 200 when an admin accesses an admin-only route', async () => {
    mockFrom
      .mockReturnValueOnce(profileChain('admin', 'IQ'))  // auth profile
      .mockReturnValueOnce({                              // GET /api/admin/config → feature_flags
        select: vi.fn().mockReturnThis(),
        order:  vi.fn().mockResolvedValue({ data: [], error: null }),
      })

    const res = await app.request('/api/admin/config', { headers: validAuthHeader() })
    expect(res.status).toBe(200)
  })
})

// ─── 4. Public routes — no auth required ─────────────────────────────────────

describe('Auth: public routes work without auth', () => {
  it('GET /api/payments/packages returns 200 without auth', async () => {
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      order:  vi.fn().mockReturnThis(),
      then:   (r: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(r),
    })

    const res = await app.request('/api/payments/packages')
    expect(res.status).toBe(200)
  })

  it('GET /api/search returns 200 without auth', async () => {
    const res = await app.request('/api/search?q=')
    expect(res.status).toBe(200)
  })
})
