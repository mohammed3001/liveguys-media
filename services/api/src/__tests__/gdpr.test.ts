import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, mockFrom, mockAuthAdmin } = vi.hoisted(() => ({
  chainSingle:   vi.fn(),
  mockFrom:      vi.fn(),
  mockAuthAdmin: { deleteUser: vi.fn().mockResolvedValue({ error: null }) },
}))

const chain: Record<string, ReturnType<typeof vi.fn>> = {
  select:      vi.fn(),
  eq:          vi.fn(),
  is:          vi.fn(),
  update:      vi.fn(),
  delete:      vi.fn(),
  insert:      vi.fn(),
  order:       vi.fn(),
  limit:       vi.fn(),
  single:      chainSingle,
  maybeSingle: vi.fn(),
}

function resetChain() {
  for (const key of ['select', 'eq', 'is', 'update', 'delete', 'insert', 'order', 'limit', 'maybeSingle']) {
    chain[key]!.mockReset().mockReturnThis()
  }
  chainSingle.mockReset()
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mockFrom,
    auth: { admin: mockAuthAdmin },
  },
}))

vi.mock('../middleware/auth', () => ({
  authMiddleware: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId',   'user-gdpr-test')
    c.set('userRole', 'viewer')
    await next()
  }),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import app from '../app'

describe('GDPR endpoints', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
    mockAuthAdmin.deleteUser.mockResolvedValue({ error: null })
  })

  describe('GET /api/users/me/export', () => {
    it('returns exported user data', async () => {
      // first two from() calls use .single() — users and profiles
      chainSingle
        .mockResolvedValueOnce({ data: { id: 'user-gdpr-test', email: 'test@test.com', role: 'viewer' }, error: null })
        .mockResolvedValueOnce({ data: { display_name: 'Test User', username: 'testuser' }, error: null })

      // remaining four from() calls end with .limit() — list queries
      chain.limit.mockResolvedValue({ data: [], error: null })

      const res = await app.request('/api/users/me/export', {
        method: 'GET',
        headers: { Authorization: 'Bearer test-token' },
      })

      expect(res.status).toBe(200)
      const body = await res.json() as Record<string, unknown>
      expect(body.data).toBeDefined()
    })
  })

  describe('DELETE /api/users/me', () => {
    it('soft-deletes the account', async () => {
      chainSingle.mockResolvedValueOnce({
        data: { role: 'viewer', deleted_at: null },
        error: null,
      })
      // update/delete chain: .eq() returns this; await chain resolves to chain (no .then = non-thenable)

      const res = await app.request('/api/users/me', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-token' },
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: { success: boolean } }
      expect(body.data.success).toBe(true)
    })

    it('returns 409 if account already deleted', async () => {
      chainSingle.mockResolvedValueOnce({
        data: { role: 'viewer', deleted_at: '2025-01-01T00:00:00Z' },
        error: null,
      })

      const res = await app.request('/api/users/me', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-token' },
      })

      expect(res.status).toBe(409)
    })

    it('returns 403 for admin accounts', async () => {
      chainSingle.mockResolvedValueOnce({
        data: { role: 'admin', deleted_at: null },
        error: null,
      })

      const res = await app.request('/api/users/me', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-token' },
      })

      expect(res.status).toBe(403)
    })
  })

  describe('POST /api/users/me/terms-accept', () => {
    it('records terms acceptance', async () => {
      // update().eq() — chain returns this; route reads `error` from result
      // Since chain has no .then, await chain resolves to chain and error is undefined (falsy → ok)

      const res = await app.request('/api/users/me/terms-accept', {
        method: 'POST',
        headers: {
          Authorization:  'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ version: '1.0' }),
      })

      expect(res.status).toBe(200)
      const body = await res.json() as { data: { accepted: boolean; version: string } }
      expect(body.data.accepted).toBe(true)
      expect(body.data.version).toBe('1.0')
    })

    it('returns 400 for missing version', async () => {
      const res = await app.request('/api/users/me/terms-accept', {
        method: 'POST',
        headers: {
          Authorization:  'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })

      expect(res.status).toBe(400)
    })
  })
})
