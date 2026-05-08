import { describe, it, expect, vi } from 'vitest'
import { Hono } from 'hono'

vi.mock('../lib/supabase', () => ({
  supabase: { from: vi.fn(), auth: { getUser: vi.fn() } },
}))

vi.mock('../lib/redis', () => ({
  redis: { get: vi.fn().mockResolvedValue(null), set: vi.fn(), del: vi.fn() },
}))

vi.mock('../lib/eligibility.service', () => ({
  checkEligibility: vi.fn().mockResolvedValue({ allowed: true }),
}))

vi.mock('../payments/wallet.service', () => ({
  getWallet: vi.fn().mockResolvedValue({ balance_credits: 100 }),
}))

import { requireEligibility, requireMinCredits } from '../middleware/guards'
import { checkEligibility } from '../lib/eligibility.service'

// Helper: build a minimal Hono app with a preset userId context variable
function buildApp(userId: string, handler: ReturnType<typeof requireEligibility>) {
  const app = new Hono()
  app.use('*', (c, next) => {
    c.set('userId', userId)
    c.set('userRole', 'viewer')
    c.set('userCountry', 'IQ')
    return next()
  })
  app.get('/test', handler, (c) => c.json({ ok: true }))
  return app
}

describe('requireEligibility', () => {
  it('returns 401 when userId is empty (unauthenticated request)', async () => {
    const app = buildApp('', requireEligibility('upload_media'))
    const res = await app.request('/test')
    expect(res.status).toBe(401)
    const body = await res.json() as { error: { code: string } }
    expect(body.error.code).toBe('UNAUTHORIZED')
    // checkEligibility must NOT be called — no DB hit for anonymous
    expect(checkEligibility).not.toHaveBeenCalled()
  })

  it('calls checkEligibility and passes through when userId is set and allowed', async () => {
    (checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ allowed: true })
    const app = buildApp('user-123', requireEligibility('upload_media'))
    const res = await app.request('/test')
    expect(res.status).toBe(200)
    expect(checkEligibility).toHaveBeenCalledWith('user-123', 'upload_media')
  })

  it('returns 403 with machine-readable code when checkEligibility denies', async () => {
    (checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      allowed: false,
      code:    'ACCOUNT_FROZEN',
      reason:  'Account is temporarily frozen',
    })
    const app = buildApp('user-123', requireEligibility('upload_media'))
    const res = await app.request('/test')
    expect(res.status).toBe(403)
    const body = await res.json() as { error: { code: string } }
    expect(body.error.code).toBe('ACCOUNT_FROZEN')
  })
})

describe('requireMinCredits', () => {
  it('passes through when balance meets minimum', async () => {
    const { getWallet } = await import('../payments/wallet.service')
    ;(getWallet as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ balance_credits: 50 })

    const app = new Hono()
    app.use('*', (c, next) => { c.set('userId', 'u1'); return next() })
    app.get('/test', requireMinCredits(10), (c) => c.json({ ok: true }))

    const res = await app.request('/test')
    expect(res.status).toBe(200)
  })

  it('returns 422 when balance is insufficient', async () => {
    const { getWallet } = await import('../payments/wallet.service')
    ;(getWallet as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ balance_credits: 5 })

    const app = new Hono()
    app.use('*', (c, next) => { c.set('userId', 'u1'); return next() })
    app.get('/test', requireMinCredits(10), (c) => c.json({ ok: true }))

    const res = await app.request('/test')
    expect(res.status).toBe(422)
    const body = await res.json() as { error: { code: string } }
    expect(body.error.code).toBe('INSUFFICIENT_BALANCE')
  })
})
