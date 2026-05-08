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

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import { serveAd, createCampaign, approveCreative, rejectCreative } from '../ads/ad.service'

// ─── Helper ───────────────────────────────────────────────────────────────────

function mockChain(result: unknown) {
  const chain = {
    select:  vi.fn().mockReturnThis(),
    insert:  vi.fn().mockReturnThis(),
    update:  vi.fn().mockReturnThis(),
    upsert:  vi.fn().mockReturnThis(),
    eq:      vi.fn().mockReturnThis(),
    or:      vi.fn().mockReturnThis(),
    order:   vi.fn().mockReturnThis(),
    limit:   vi.fn().mockReturnThis(),
    single:  vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  return chain
}

function makeCreativeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'creative-1', campaign_id: 'camp-1', title: 'Test Ad', cta_text: 'Learn more',
    image_url: 'https://cdn.test/img.jpg', click_url: 'https://example.com',
    placement: 'in_feed', review_status: 'approved', rejection_reason: null,
    reviewed_by: 'admin-1', reviewed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    ad_campaigns: {
      id: 'camp-1', status: 'active', budget_credits: 1000, spent_credits: 0,
      daily_budget_credits: null, daily_spent_credits: 0,
      daily_reset_at: new Date().toISOString(), starts_at: null, ends_at: null,
    },
    ...overrides,
  }
}

beforeEach(() => vi.clearAllMocks())

// ─── serveAd ──────────────────────────────────────────────────────────────────

describe('serveAd', () => {
  it('returns an approved creative when budget is available', async () => {
    const creative = makeCreativeRow()

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [creative], error: null }),
    })

    mockRpc.mockResolvedValueOnce({ data: 'SUCCESS', error: null })

    const result = await serveAd({ placement: 'in_feed', userId: 'user-1' })

    expect(result).not.toBeNull()
    expect(result!.creative.id).toBe('creative-1')
    expect(result!.creative.reviewStatus).toBe('approved')
    expect(mockRpc).toHaveBeenCalledWith('spend_ad_budget', expect.objectContaining({
      p_creative_id:  'creative-1',
      p_user_id:      'user-1',
      p_cost_credits: 1,
    }))
  })

  it('returns null when no approved creatives exist', async () => {
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [], error: null }),
    })

    const result = await serveAd({ placement: 'in_feed' })
    expect(result).toBeNull()
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('returns null when total budget is exhausted', async () => {
    const creative = makeCreativeRow({
      ad_campaigns: {
        id: 'camp-1', status: 'active', budget_credits: 100, spent_credits: 100,
        daily_budget_credits: null, daily_spent_credits: 0,
        daily_reset_at: new Date().toISOString(), starts_at: null, ends_at: null,
      },
    })

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [creative], error: null }),
    })

    const result = await serveAd({ placement: 'in_feed' })
    expect(result).toBeNull()
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('returns null when daily budget is exhausted but total budget remains', async () => {
    const creative = makeCreativeRow({
      ad_campaigns: {
        id: 'camp-1', status: 'active', budget_credits: 1000, spent_credits: 50,
        daily_budget_credits: 50, daily_spent_credits: 50,
        daily_reset_at: new Date().toISOString(), starts_at: null, ends_at: null,
      },
    })

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [creative], error: null }),
    })

    const result = await serveAd({ placement: 'in_feed' })
    expect(result).toBeNull()
  })

  it('resets daily budget when reset_at is from a previous day', async () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)

    const creative = makeCreativeRow({
      ad_campaigns: {
        id: 'camp-1', status: 'active', budget_credits: 1000, spent_credits: 10,
        daily_budget_credits: 50, daily_spent_credits: 50,
        daily_reset_at: yesterday.toISOString(), starts_at: null, ends_at: null,
      },
    })

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [creative], error: null }),
    })

    mockRpc.mockResolvedValueOnce({ data: 'SUCCESS', error: null })

    const result = await serveAd({ placement: 'in_feed' })
    // daily_spent is reset to 0 in local filter, so 0 + 1 <= 50 → eligible
    expect(result).not.toBeNull()
  })

  it('returns null when RPC returns BUDGET_EXHAUSTED', async () => {
    const creative = makeCreativeRow()

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [creative], error: null }),
    })

    mockRpc.mockResolvedValueOnce({ data: 'BUDGET_EXHAUSTED', error: null })

    const result = await serveAd({ placement: 'in_feed' })
    expect(result).toBeNull()
  })

  it('selects the campaign with lowest spend ratio first (fair rotation)', async () => {
    const highSpend = makeCreativeRow({
      id: 'creative-high', ad_campaigns: {
        id: 'camp-high', status: 'active', budget_credits: 100, spent_credits: 80,
        daily_budget_credits: null, daily_spent_credits: 0,
        daily_reset_at: new Date().toISOString(), starts_at: null, ends_at: null,
      },
    })
    const lowSpend = makeCreativeRow({
      id: 'creative-low', ad_campaigns: {
        id: 'camp-low', status: 'active', budget_credits: 100, spent_credits: 10,
        daily_budget_credits: null, daily_spent_credits: 0,
        daily_reset_at: new Date().toISOString(), starts_at: null, ends_at: null,
      },
    })

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq:     vi.fn().mockReturnThis(),
      or:     vi.fn().mockReturnThis(),
      limit:  vi.fn().mockResolvedValue({ data: [highSpend, lowSpend], error: null }),
    })

    mockRpc.mockResolvedValueOnce({ data: 'SUCCESS', error: null })

    await serveAd({ placement: 'in_feed' })

    expect(mockRpc).toHaveBeenCalledWith('spend_ad_budget', expect.objectContaining({
      p_creative_id: 'creative-low',
    }))
  })
})

// ─── createCampaign ───────────────────────────────────────────────────────────

describe('createCampaign', () => {
  it('creates campaign and returns mapped data', async () => {
    const row = {
      id: 'camp-1', advertiser_id: 'adv-1', name: 'Summer Sale',
      budget_credits: 5000, spent_credits: 0, daily_budget_credits: 500, daily_spent_credits: 0,
      daily_reset_at: new Date().toISOString(), status: 'draft',
      starts_at: null, ends_at: null, targeting: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }

    mockFrom.mockReturnValueOnce(mockChain({ data: row, error: null }))

    const campaign = await createCampaign({
      advertiserId:        'adv-1',
      name:                'Summer Sale',
      budgetCredits:       5000,
      dailyBudgetCredits:  500,
    })

    expect(campaign.name).toBe('Summer Sale')
    expect(campaign.budgetCredits).toBe(5000)
    expect(campaign.status).toBe('draft')
    expect(campaign.dailyBudgetCredits).toBe(500)
  })
})

// ─── approveCreative ─────────────────────────────────────────────────────────

describe('approveCreative', () => {
  it('sets review_status to approved and records reviewer', async () => {
    const row = {
      id: 'creative-1', campaign_id: 'camp-1', title: 'Test', cta_text: 'Click',
      image_url: 'https://cdn.test/img.jpg', click_url: 'https://example.com',
      placement: 'in_feed', review_status: 'approved', rejection_reason: null,
      reviewed_by: 'admin-1', reviewed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    }

    mockFrom.mockReturnValueOnce(mockChain({ data: row, error: null }))

    const creative = await approveCreative('creative-1', 'admin-1')

    expect(creative.reviewStatus).toBe('approved')
    expect(creative.reviewedBy).toBe('admin-1')
  })

  it('throws 404 when creative not found', async () => {
    mockFrom.mockReturnValueOnce(mockChain({ data: null, error: { message: 'Not found' } }))

    await expect(approveCreative('missing', 'admin-1'))
      .rejects.toMatchObject({ status: 404 })
  })
})

// ─── rejectCreative ───────────────────────────────────────────────────────────

describe('rejectCreative', () => {
  it('sets review_status to rejected with reason', async () => {
    const row = {
      id: 'creative-1', campaign_id: 'camp-1', title: 'Test', cta_text: 'Click',
      image_url: 'https://cdn.test/img.jpg', click_url: 'https://example.com',
      placement: 'in_feed', review_status: 'rejected', rejection_reason: 'Violates policy',
      reviewed_by: 'admin-1', reviewed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    }

    mockFrom.mockReturnValueOnce(mockChain({ data: row, error: null }))

    const creative = await rejectCreative('creative-1', 'admin-1', 'Violates policy')

    expect(creative.reviewStatus).toBe('rejected')
    expect(creative.rejectionReason).toBe('Violates policy')
  })
})
