import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { rpcMock, chainSingle, chainMaybeSingle, chainSelect, chainUpdate, chainInsert } = vi.hoisted(() => ({
  rpcMock:          vi.fn(),
  chainSingle:      vi.fn(),
  chainMaybeSingle: vi.fn(),
  chainSelect:      vi.fn().mockReturnThis(),
  chainUpdate:      vi.fn().mockReturnThis(),
  chainInsert:      vi.fn().mockReturnThis(),
}))

const chain = {
  select:      chainSelect,
  eq:          vi.fn().mockReturnThis(),
  in:          vi.fn().mockReturnThis(),
  or:          vi.fn().mockReturnThis(),
  limit:       vi.fn().mockReturnThis(),
  order:       vi.fn().mockReturnThis(),
  insert:      chainInsert,
  update:      chainUpdate,
  delete:      vi.fn().mockReturnThis(),
  upsert:      vi.fn().mockReturnThis(),
  single:      chainSingle,
  maybeSingle: chainMaybeSingle,
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: vi.fn(() => chain), rpc: rpcMock },
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/config', () => ({
  getPlatformConfig: vi.fn().mockResolvedValue(20),
}))

vi.mock('../payments/wallet.service', () => ({
  lockWallet:   vi.fn().mockResolvedValue({ success: true }),
  unlockWallet: vi.fn().mockResolvedValue(undefined),
  getWallet:    vi.fn().mockResolvedValue({ balance_credits: 10000, balance_payable_usd: 0, locked_balance: 0 }),
}))

import { supabase }          from '../lib/supabase'
import { audit }             from '../lib/audit.service'
import { lockWallet }        from '../payments/wallet.service'
import {
  subscribe,
  cancelSubscription,
  checkSubscriptionAccess,
} from '../monetization/subscription.service'
import { purchasePpv, checkPpvAccess } from '../monetization/ppv.service'
import { sendTip }                     from '../monetization/tip.service'
import {
  requestPayout,
  approvePayout,
  rejectPayout,
} from '../monetization/payout.service'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resetChain() {
  vi.clearAllMocks()
  chain.eq.mockReturnThis()
  chain.in.mockReturnThis()
  chain.or.mockReturnThis()
  chain.limit.mockReturnThis()
  chain.order.mockReturnThis()
  chain.delete.mockReturnThis()
  chain.upsert.mockReturnThis()
  chainSelect.mockReturnThis()
  chainUpdate.mockReturnThis()
  chainInsert.mockReturnThis()
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue(chain)
}

beforeEach(resetChain)

// ─── subscribe ────────────────────────────────────────────────────────────────

describe('subscribe', () => {
  it('throws 404 when tier not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(subscribe('u1', 'creator-1', 'tier-1')).rejects.toMatchObject({ status: 404 })
  })

  it('throws 409 ALREADY_SUBSCRIBED', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'tier-1', price_credits: 500 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'ALREADY_SUBSCRIBED' }, error: null })
    await expect(subscribe('u1', 'creator-1', 'tier-1')).rejects.toMatchObject({ status: 409, code: 'ALREADY_SUBSCRIBED' })
    expect(audit).not.toHaveBeenCalled()
  })

  it('throws 422 INSUFFICIENT_BALANCE', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'tier-1', price_credits: 500 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'INSUFFICIENT_BALANCE' }, error: null })
    await expect(subscribe('u1', 'creator-1', 'tier-1')).rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
  })

  it('throws 422 SELF_SUBSCRIBE', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'tier-1', price_credits: 500 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'SELF_SUBSCRIBE' }, error: null })
    await expect(subscribe('creator-1', 'creator-1', 'tier-1')).rejects.toMatchObject({ status: 422, code: 'SELF_SUBSCRIBE' })
  })

  it('creates subscription on SUCCESS and audits', async () => {
    chainSingle
      .mockResolvedValueOnce({ data: { id: 'tier-1', price_credits: 500 }, error: null })  // tier fetch
      .mockResolvedValueOnce({ data: { id: 'sub-1', subscriber_id: 'u1', creator_id: 'creator-1', status: 'active', renewed_count: 0, platform_fee_pct: 20 }, error: null }) // sub fetch
    rpcMock.mockResolvedValueOnce({
      data: { status: 'SUCCESS', subscriptionId: 'sub-1', eventType: 'created', creatorCut: 400, platformCut: 100 },
      error: null,
    })

    const result = await subscribe('u1', 'creator-1', 'tier-1')
    expect(result.id).toBe('sub-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'subscription.created' }))
  })
})

// ─── cancelSubscription ───────────────────────────────────────────────────────

describe('cancelSubscription', () => {
  it('throws 404 when not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(cancelSubscription('u1', 'creator-1')).rejects.toMatchObject({ status: 404 })
  })

  it('throws 409 when already cancelled', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'sub-1', status: 'cancelled', subscriber_id: 'u1' }, error: null })
    await expect(cancelSubscription('u1', 'creator-1')).rejects.toMatchObject({ status: 409, code: 'ALREADY_CANCELLED' })
  })

  it('throws 422 when subscription expired', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'sub-1', status: 'expired', subscriber_id: 'u1' }, error: null })
    await expect(cancelSubscription('u1', 'creator-1')).rejects.toMatchObject({ status: 422, code: 'SUBSCRIPTION_EXPIRED' })
  })

  it('cancels active subscription and audits', async () => {
    const sub = { id: 'sub-1', status: 'active', subscriber_id: 'u1', creator_id: 'creator-1', renewed_count: 0, platform_fee_pct: 20 }
    chainSingle
      .mockResolvedValueOnce({ data: sub, error: null })   // fetch
      .mockResolvedValueOnce({ data: { ...sub, status: 'cancelled' }, error: null }) // after update
    chainInsert.mockResolvedValueOnce({ data: null, error: null }) // subscription_events insert

    const result = await cancelSubscription('u1', 'creator-1')
    expect(result.status).toBe('cancelled')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'subscription.cancelled' }))
  })
})

// ─── checkSubscriptionAccess ──────────────────────────────────────────────────

describe('checkSubscriptionAccess', () => {
  it('returns false when no subscription', async () => {
    chainMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(false)
  })

  it('returns true for active subscription within period', async () => {
    const futureDate = new Date(Date.now() + 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { status: 'active', next_renewal: futureDate, grace_period_ends_at: null }, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(true)
  })

  it('returns true for cancelled subscription still in period', async () => {
    const futureDate = new Date(Date.now() + 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { status: 'cancelled', next_renewal: futureDate, grace_period_ends_at: null }, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(true)
  })

  it('returns false for cancelled subscription past period', async () => {
    const pastDate = new Date(Date.now() - 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { status: 'cancelled', next_renewal: pastDate, grace_period_ends_at: null }, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(false)
  })

  it('returns true for past_due subscription within grace period', async () => {
    const futureGrace = new Date(Date.now() + 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { status: 'past_due', next_renewal: null, grace_period_ends_at: futureGrace }, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(true)
  })

  it('returns false for past_due subscription with expired grace', async () => {
    const pastGrace = new Date(Date.now() - 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { status: 'past_due', next_renewal: null, grace_period_ends_at: pastGrace }, error: null })
    expect(await checkSubscriptionAccess('u1', 'creator-1')).toBe(false)
  })
})

// ─── purchasePpv ──────────────────────────────────────────────────────────────

describe('purchasePpv', () => {
  it('throws 404 when post not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' }))
      .rejects.toMatchObject({ status: 404 })
  })

  it('throws 422 when post is not PPV', async () => {
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'c1', visibility: 'public', price: null }, error: null })
    await expect(purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' }))
      .rejects.toMatchObject({ status: 422, code: 'NOT_PPV' })
  })

  it('throws 422 SELF_PURCHASE', async () => {
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'u1', visibility: 'ppv', price: 5 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: 'SELF_PURCHASE', error: null })
    await expect(purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' }))
      .rejects.toMatchObject({ status: 422, code: 'SELF_PURCHASE' })
  })

  it('throws 409 ALREADY_PURCHASED', async () => {
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'c1', visibility: 'ppv', price: 5 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: 'ALREADY_PURCHASED', error: null })
    await expect(purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' }))
      .rejects.toMatchObject({ status: 409, code: 'ALREADY_PURCHASED' })
  })

  it('throws 422 INSUFFICIENT_BALANCE', async () => {
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'c1', visibility: 'ppv', price: 5 }, error: null })
    rpcMock.mockResolvedValueOnce({ data: 'INSUFFICIENT_BALANCE', error: null })
    await expect(purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' }))
      .rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
  })

  it('returns purchase on SUCCESS and audits', async () => {
    const purchase = { id: 'purchase-1', buyer_id: 'u1', content_type: 'post', content_id: 'p1', creator_id: 'c1', price_credits: 500, platform_cut_credits: 100, creator_cut_credits: 400, purchased_at: '2025-01-01T00:00:00Z', expires_at: null }
    chainSingle
      .mockResolvedValueOnce({ data: { creator_id: 'c1', visibility: 'ppv', price: 5 }, error: null })
      .mockResolvedValueOnce({ data: purchase, error: null })
    rpcMock.mockResolvedValueOnce({ data: 'SUCCESS', error: null })

    const result = await purchasePpv({ buyerId: 'u1', contentType: 'post', contentId: 'p1' })
    expect(result.id).toBe('purchase-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ppv.purchased' }))
  })
})

// ─── checkPpvAccess ───────────────────────────────────────────────────────────

describe('checkPpvAccess', () => {
  it('returns false when no purchase row', async () => {
    chainMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await checkPpvAccess('u1', 'post', 'p1')).toBe(false)
  })

  it('returns true for permanent access (no expiry)', async () => {
    chainMaybeSingle.mockResolvedValueOnce({ data: { id: 'pur-1', expires_at: null }, error: null })
    expect(await checkPpvAccess('u1', 'post', 'p1')).toBe(true)
  })

  it('returns true when expiry is in the future', async () => {
    const futureDate = new Date(Date.now() + 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { id: 'pur-1', expires_at: futureDate }, error: null })
    expect(await checkPpvAccess('u1', 'post', 'p1')).toBe(true)
  })

  it('returns false when access has expired', async () => {
    const pastDate = new Date(Date.now() - 86400_000).toISOString()
    chainMaybeSingle.mockResolvedValueOnce({ data: { id: 'pur-1', expires_at: pastDate }, error: null })
    expect(await checkPpvAccess('u1', 'post', 'p1')).toBe(false)
  })
})

// ─── sendTip ──────────────────────────────────────────────────────────────────

describe('sendTip', () => {
  it('throws 404 when creator not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(sendTip({ senderId: 'u1', creatorId: 'c1', amountCredits: 100 }))
      .rejects.toMatchObject({ status: 404 })
  })

  it('throws 422 SELF_TIP', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'c1', is_active: true }, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'SELF_TIP' }, error: null })
    await expect(sendTip({ senderId: 'c1', creatorId: 'c1', amountCredits: 100 }))
      .rejects.toMatchObject({ status: 422, code: 'SELF_TIP' })
  })

  it('throws 422 INSUFFICIENT_BALANCE', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'c1', is_active: true }, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'INSUFFICIENT_BALANCE' }, error: null })
    await expect(sendTip({ senderId: 'u1', creatorId: 'c1', amountCredits: 9999999 }))
      .rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
    expect(audit).not.toHaveBeenCalled()
  })

  it('returns tip and audits on SUCCESS', async () => {
    const tip = { id: 'tip-1', sender_id: 'u1', creator_id: 'c1', amount_credits: 100, platform_cut_credits: 15, creator_cut_credits: 85, message: null, post_id: null, session_id: null, sent_at: '2025-01-01T00:00:00Z' }
    chainSingle
      .mockResolvedValueOnce({ data: { id: 'c1', is_active: true }, error: null })
      .mockResolvedValueOnce({ data: tip, error: null })
    rpcMock.mockResolvedValueOnce({ data: { status: 'SUCCESS', tipId: 'tip-1', amountCredits: 100, creatorCut: 85, platformCut: 15 }, error: null })

    const result = await sendTip({ senderId: 'u1', creatorId: 'c1', amountCredits: 100 })
    expect(result.id).toBe('tip-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'tip.sent' }))
  })
})

// ─── requestPayout ────────────────────────────────────────────────────────────

describe('requestPayout', () => {
  it('throws 422 when below minimum ($20)', async () => {
    await expect(requestPayout({ creatorId: 'c1', gatewayCode: 'aps', amountUsd: 5 }))
      .rejects.toMatchObject({ status: 422, code: 'BELOW_MINIMUM' })
  })

  it('throws 409 when payout already in progress', async () => {
    chainMaybeSingle.mockResolvedValueOnce({ data: { id: 'p1', status: 'pending' }, error: null })
    await expect(requestPayout({ creatorId: 'c1', gatewayCode: 'aps', amountUsd: 50 }))
      .rejects.toMatchObject({ status: 409, code: 'PAYOUT_IN_PROGRESS' })
  })

  it('throws 422 when lockWallet fails (insufficient balance)', async () => {
    chainMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    chainSingle.mockResolvedValueOnce({ data: { id: 'payout-1', creator_id: 'c1', amount: 50, status: 'pending', created_at: '2025-01-01T00:00:00Z', gateway_code: 'aps', currency: 'USD' }, error: null })
    ;(lockWallet as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ success: false, error: 'Insufficient balance' })

    await expect(requestPayout({ creatorId: 'c1', gatewayCode: 'aps', amountUsd: 50 }))
      .rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_BALANCE' })
  })

  it('creates payout, locks wallet, and audits on success', async () => {
    const payout = { id: 'payout-1', creator_id: 'c1', amount: 50, currency: 'USD', net_amount: 49, platform_fee: 1, status: 'pending', gateway_code: 'aps', retry_count: 0, created_at: '2025-01-01T00:00:00Z' }
    chainMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    chainSingle.mockResolvedValueOnce({ data: payout, error: null })
    ;(lockWallet as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ success: true })

    const result = await requestPayout({ creatorId: 'c1', gatewayCode: 'aps', amountUsd: 50 })
    expect(result.id).toBe('payout-1')
    expect(result.status).toBe('pending')
    expect(lockWallet).toHaveBeenCalledWith('c1', 50, 'payout-1')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'payout.requested' }))
  })
})

// ─── approvePayout ────────────────────────────────────────────────────────────

describe('approvePayout', () => {
  it('throws 404 when payout not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(approvePayout('p1', 'admin-1')).rejects.toMatchObject({ status: 404 })
  })

  it('throws 422 when payout is not pending', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'p1', status: 'processing' }, error: null })
    await expect(approvePayout('p1', 'admin-1')).rejects.toMatchObject({ status: 422, code: 'INVALID_STATUS' })
  })

  it('approves pending payout and audits', async () => {
    const payout = { id: 'p1', creator_id: 'c1', amount: 50, status: 'pending', gateway_code: 'aps', currency: 'USD', retry_count: 0, created_at: '2025-01-01T00:00:00Z' }
    chainSingle
      .mockResolvedValueOnce({ data: payout, error: null })
      .mockResolvedValueOnce({ data: { ...payout, status: 'processing' }, error: null })

    const result = await approvePayout('p1', 'admin-1', 'Looks good')
    expect(result.status).toBe('processing')
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'payout.approved' }))
  })
})

// ─── rejectPayout ─────────────────────────────────────────────────────────────

describe('rejectPayout', () => {
  it('throws 422 when payout is not pending', async () => {
    chainSingle.mockResolvedValueOnce({ data: { id: 'p1', status: 'processing' }, error: null })
    await expect(rejectPayout('p1', 'admin-1', 'Not eligible')).rejects.toMatchObject({ status: 422 })
  })

  it('rejects payout, refunds lock, and audits', async () => {
    const payout = { id: 'p1', creator_id: 'c1', amount: 50, status: 'pending', gateway_code: 'aps', currency: 'USD', retry_count: 0, created_at: '2025-01-01T00:00:00Z' }
    chainSingle
      .mockResolvedValueOnce({ data: payout, error: null })
      .mockResolvedValueOnce({ data: { ...payout, status: 'rejected' }, error: null })

    const { unlockWallet } = await import('../payments/wallet.service')
    const result = await rejectPayout('p1', 'admin-1', 'Fraud detected')
    expect(result.status).toBe('rejected')
    expect(unlockWallet).toHaveBeenCalledWith('c1', 50, 'p1', false)
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'payout.rejected' }))
  })
})
