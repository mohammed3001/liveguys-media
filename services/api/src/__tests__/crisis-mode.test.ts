import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, mockFrom, passThrough, passThroughFactory } = vi.hoisted(() => {
  const passThrough        = vi.fn(async (_c: unknown, next: () => Promise<void>) => { await next() })
  const passThroughFactory = vi.fn(() => passThrough)
  return {
    chainSingle:      vi.fn(),
    mockFrom:         vi.fn(),
    passThrough,
    passThroughFactory,
  }
})

const chain: Record<string, ReturnType<typeof vi.fn>> = {
  select:      vi.fn(),
  eq:          vi.fn(),
  in:          vi.fn(),
  update:      vi.fn(),
  order:       vi.fn(),
  single:      chainSingle,
  maybeSingle: vi.fn(),
}

function resetChain() {
  for (const key of ['select', 'eq', 'in', 'update', 'order']) {
    chain[key]!.mockReset().mockReturnThis()
  }
  chainSingle.mockReset()
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../middleware/auth', () => ({
  authMiddleware: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId',   'admin-test')
    c.set('userRole', 'admin')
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

describe('Crisis Mode endpoints', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
  })

  describe('GET /api/admin/crisis-mode/status', () => {
    it('returns all system flag states', async () => {
      chain.in.mockResolvedValue({
        data: [
          { key: 'system.crisis_mode',       enabled: false },
          { key: 'system.uploads_enabled',   enabled: true  },
          { key: 'system.payments_enabled',  enabled: true  },
          { key: 'system.streaming_enabled', enabled: true  },
        ],
        error: null,
      })

      const res = await app.request('/api/admin/crisis-mode/status', {
        headers: { Authorization: 'Bearer admin-token' },
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: Record<string, boolean> }
      expect(body.data.crisisMode).toBe(false)
      expect(body.data.uploadsEnabled).toBe(true)
      expect(body.data.paymentsEnabled).toBe(true)
    })
  })

  describe('POST /api/admin/crisis-mode/activate', () => {
    it('disables uploads, payments, streaming and enables crisis_mode', async () => {
      chain.update.mockReturnThis()
      chain.eq.mockResolvedValue({ error: null })

      const res = await app.request('/api/admin/crisis-mode/activate', {
        method: 'POST',
        headers: {
          Authorization:  'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Detected potential DDoS attack on payment endpoints' }),
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: { active: boolean; disabledFlags: string[] } }
      expect(body.data.active).toBe(true)
      expect(body.data.disabledFlags).toContain('payments')
      expect(body.data.disabledFlags).toContain('uploads')
      expect(body.data.disabledFlags).toContain('streaming')
    })

    it('requires a reason of at least 10 characters', async () => {
      const res = await app.request('/api/admin/crisis-mode/activate', {
        method: 'POST',
        headers: {
          Authorization:  'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'short' }),
      })

      expect(res.status).toBe(400)
    })
  })

  describe('POST /api/admin/crisis-mode/deactivate', () => {
    it('re-enables all system flags and disables crisis_mode', async () => {
      chain.update.mockReturnThis()
      chain.eq.mockResolvedValue({ error: null })

      const res = await app.request('/api/admin/crisis-mode/deactivate', {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-token' },
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: { active: boolean; restoredFlags: string[] } }
      expect(body.data.active).toBe(false)
      expect(body.data.restoredFlags).toContain('payments')
    })
  })

  describe('PATCH /api/admin/config/:key', () => {
    it('updates a feature flag', async () => {
      chain.update.mockReturnThis()
      // First call: initial fetch (.single()) — returns existing flag
      chainSingle.mockResolvedValueOnce({ data: { key: 'system.uploads_enabled', is_enabled: true }, error: null })
      // Second call: post-update fetch (.maybeSingle()) — returns updated flag
      chain.maybeSingle.mockResolvedValueOnce({ data: { key: 'system.uploads_enabled', is_enabled: false, updated_at: '2025-01-01T00:00:00Z' }, error: null })

      const res = await app.request('/api/admin/config/system.uploads_enabled', {
        method: 'PATCH',
        headers: {
          Authorization:  'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_enabled: false }),
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: { is_enabled: boolean } }
      expect(body.data.is_enabled).toBe(false)
    })

    it('returns 404 for unknown config key', async () => {
      chainSingle.mockResolvedValueOnce({ data: null, error: null })

      const res = await app.request('/api/admin/config/nonexistent.key', {
        method: 'PATCH',
        headers: {
          Authorization:  'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_enabled: false }),
      })

      expect(res.status).toBe(404)
    })
  })
})
