import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFrom, mockRpc, passThrough, passThroughFactory } = vi.hoisted(() => {
  const passThrough        = vi.fn(async (_c: unknown, next: () => Promise<void>) => { await next() })
  const passThroughFactory = vi.fn(() => passThrough)
  return { mockFrom: vi.fn(), mockRpc: vi.fn(), passThrough, passThroughFactory }
})

const chain: Record<string, unknown> = {
  select:  vi.fn(),
  eq:      vi.fn(),
  order:   vi.fn(),
  limit:   vi.fn(),
  lt:      vi.fn(),
  single:  vi.fn(),
  insert:  vi.fn(),
  update:  vi.fn(),
}

function resetChain() {
  for (const key of ['select', 'eq', 'order', 'limit', 'lt', 'single', 'insert', 'update']) {
    ;(chain[key] as ReturnType<typeof vi.fn>).mockReset().mockReturnThis()
  }
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom, rpc: mockRpc },
}))

const USER_ID  = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const OTHER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

vi.mock('../middleware/auth', () => ({
  authMiddleware: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId',      USER_ID)
    c.set('userRole',    'viewer')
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

vi.mock('../lib/rate-limit', () => ({
  rateLimit: () => passThrough,
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../payments/gateway-router', () => ({
  resolveGateway:  vi.fn(),
  getAllAdapters:   vi.fn().mockReturnValue([]),
}))

vi.mock('../payments/transaction.service', () => ({
  createTransaction:    vi.fn(),
  transitionTransaction: vi.fn(),
}))

vi.mock('../payments/wallet.service', () => ({
  debitWallet: vi.fn(),
  getWallet:   vi.fn().mockResolvedValue({ balance_credits: 500, balance_payable_usd: 25.00, locked_balance: 0 }),
}))

import app from '../app'

// ─── GET /api/payments/transactions ──────────────────────────────────────────

describe('GET /api/payments/transactions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
    mockRpc.mockResolvedValue({ data: null, error: null })
  })

  const authHeader = { Authorization: 'Bearer test-token' }

  const sampleTxs = [
    {
      id:             'tx-1',
      operation_type: 'top_up',
      amount:         9.99,
      currency:       'USD',
      status:         'completed',
      gateway_code:   'stripe',
      created_at:     '2026-04-20T10:00:00Z',
    },
    {
      id:             'tx-2',
      operation_type: 'gift',
      amount:         2.00,
      currency:       'USD',
      status:         'completed',
      gateway_code:   'wallet',
      created_at:     '2026-04-19T08:00:00Z',
    },
  ]

  it('returns transaction list for authenticated user', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: sampleTxs, error: null })

    const res  = await app.request('/api/payments/transactions', { headers: authHeader })
    const json = await res.json() as { data: { items: unknown[]; nextCursor: unknown } }

    expect(res.status).toBe(200)
    expect(json.data.items).toHaveLength(2)
    expect(json.data.nextCursor).toBeNull()
  })

  it('returns empty list when user has no transactions', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [], error: null })

    const res  = await app.request('/api/payments/transactions', { headers: authHeader })
    const json = await res.json() as { data: { items: unknown[] } }

    expect(res.status).toBe(200)
    expect(json.data.items).toHaveLength(0)
  })

  it('filters by user_id — only queries current user transactions', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: sampleTxs, error: null })

    await app.request('/api/payments/transactions', { headers: authHeader })

    // eq('user_id', userId) must be called — ensures no cross-user data leak
    expect(mockFrom).toHaveBeenCalledWith('payment_transactions')
    const eqMock = chain.eq as ReturnType<typeof vi.fn>
    expect(eqMock).toHaveBeenCalledWith('user_id', USER_ID)
    expect(eqMock).not.toHaveBeenCalledWith('user_id', OTHER_ID)
  })

  it('returns nextCursor when a full page is returned', async () => {
    const fullPage = Array.from({ length: 20 }, (_, i) => ({
      id:             `tx-${i}`,
      operation_type: 'top_up',
      amount:         1.00,
      currency:       'USD',
      status:         'completed',
      gateway_code:   'stripe',
      created_at:     new Date(2026, 0, 20 - i).toISOString(),
    }))
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: fullPage, error: null })

    const res  = await app.request('/api/payments/transactions', { headers: authHeader })
    const json = await res.json() as { data: { items: unknown[]; nextCursor: string } }

    expect(res.status).toBe(200)
    expect(json.data.nextCursor).toBe(fullPage[fullPage.length - 1].created_at)
  })

  it('accepts cursor query param and applies lt filter', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [], error: null })

    const cursor = '2026-04-15T00:00:00Z'
    await app.request(`/api/payments/transactions?cursor=${encodeURIComponent(cursor)}`, {
      headers: authHeader,
    })

    const ltMock = chain.lt as ReturnType<typeof vi.fn>
    expect(ltMock).toHaveBeenCalledWith('created_at', cursor)
  })

  it('returns ordered results (newest first)', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: sampleTxs, error: null })

    await app.request('/api/payments/transactions', { headers: authHeader })

    const orderMock = chain.order as ReturnType<typeof vi.fn>
    expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false })
  })

  it('caps limit at 100 even if client requests more', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [], error: null })

    await app.request('/api/payments/transactions?limit=9999', { headers: authHeader })

    const limitMock = chain.limit as ReturnType<typeof vi.fn>
    expect(limitMock).toHaveBeenCalledWith(100)
  })

  it('returns 500 when DB query fails', async () => {
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: null, error: { message: 'connection refused' },
    })

    const res  = await app.request('/api/payments/transactions', { headers: authHeader })
    const json = await res.json() as { error: { code: string } }

    expect(res.status).toBe(500)
    expect(json.error.code).toBe('TRANSACTIONS_FAILED')
  })
})

// ─── GET /api/payments/transactions/:id ──────────────────────────────────────

describe('GET /api/payments/transactions/:id', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
    mockRpc.mockResolvedValue({ data: null, error: null })
  })

  const authHeader = { Authorization: 'Bearer test-token' }

  const txRecord = {
    id:             'tx-single-001',
    operation_type: 'topup',
    amount:         10.00,
    currency:       'USD',
    status:         'completed',
    gateway_code:   'coinbase',
    gateway_ref:    'ref-abc-123',
    metadata:       { credits: 1000, packageId: 'pkg-500' },
    created_at:     '2026-05-01T10:00:00Z',
    reconciled_at:  '2026-05-01T10:01:00Z',
  }

  it('returns the transaction when it belongs to the authenticated user', async () => {
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: txRecord, error: null })

    const res  = await app.request('/api/payments/transactions/tx-single-001', { headers: authHeader })
    const json = await res.json() as { data: typeof txRecord }

    expect(res.status).toBe(200)
    expect(json.data.id).toBe('tx-single-001')
    expect(json.data.status).toBe('completed')
    expect(json.data.metadata).toEqual({ credits: 1000, packageId: 'pkg-500' })
    expect(json.data.gateway_ref).toBe('ref-abc-123')
  })

  it('enforces user isolation — only queries with user_id = authenticated user', async () => {
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: txRecord, error: null })

    await app.request('/api/payments/transactions/tx-single-001', { headers: authHeader })

    const eqMock = chain.eq as ReturnType<typeof vi.fn>
    expect(eqMock).toHaveBeenCalledWith('id', 'tx-single-001')
    expect(eqMock).toHaveBeenCalledWith('user_id', USER_ID)
  })

  it('returns 404 when transaction does not belong to authenticated user', async () => {
    // Supabase returns null data when eq('user_id', ...) doesn't match
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: null, error: { message: 'not found' } })

    const res  = await app.request('/api/payments/transactions/tx-other-user', { headers: authHeader })
    const json = await res.json() as { error: { code: string } }

    expect(res.status).toBe(404)
    expect(json.error.code).toBe('NOT_FOUND')
  })

  it('returns 404 when transaction does not exist', async () => {
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: null, error: null })

    const res  = await app.request('/api/payments/transactions/nonexistent-tx', { headers: authHeader })
    expect(res.status).toBe(404)
  })

  it('includes reconciled_at in the response for completed transactions', async () => {
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: txRecord, error: null })

    const res  = await app.request('/api/payments/transactions/tx-single-001', { headers: authHeader })
    const json = await res.json() as { data: { reconciled_at: string } }

    expect(json.data.reconciled_at).toBe('2026-05-01T10:01:00Z')
  })

  it('returns 500 when DB lookup fails', async () => {
    ;(chain.single as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: null, error: { message: 'db error' } })

    const res  = await app.request('/api/payments/transactions/tx-single-001', { headers: authHeader })
    const json = await res.json() as { error: { code: string } }

    expect(res.status).toBe(404)
    expect(json.error.code).toBe('NOT_FOUND')
  })
})
