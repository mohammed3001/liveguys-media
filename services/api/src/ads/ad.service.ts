import { supabase } from '../lib/supabase'
import { audit }    from '../lib/audit.service'

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'ended'
export type ReviewStatus   = 'pending' | 'approved' | 'rejected'
export type Placement      = 'in_feed' | 'banner' | 'overlay'

export interface Campaign {
  id:                 string
  advertiserId:       string
  name:               string
  budgetCredits:      number
  spentCredits:       number
  dailyBudgetCredits: number | null
  dailySpentCredits:  number
  status:             CampaignStatus
  startsAt:           string | null
  endsAt:             string | null
  targeting:          Record<string, unknown>
  createdAt:          string
  updatedAt:          string
}

export interface Creative {
  id:              string
  campaignId:      string
  title:           string
  ctaText:         string
  imageUrl:        string
  clickUrl:        string
  placement:       Placement
  reviewStatus:    ReviewStatus
  rejectionReason: string | null
  reviewedBy:      string | null
  reviewedAt:      string | null
  createdAt:       string
}

function mapCampaign(r: Record<string, unknown>): Campaign {
  return {
    id:                 r.id                   as string,
    advertiserId:       r.advertiser_id        as string,
    name:               r.name                 as string,
    budgetCredits:      r.budget_credits       as number,
    spentCredits:       r.spent_credits        as number,
    dailyBudgetCredits: (r.daily_budget_credits as number) ?? null,
    dailySpentCredits:  r.daily_spent_credits  as number,
    status:             r.status               as CampaignStatus,
    startsAt:           (r.starts_at           as string) ?? null,
    endsAt:             (r.ends_at             as string) ?? null,
    targeting:          (r.targeting           as Record<string, unknown>) ?? {},
    createdAt:          r.created_at           as string,
    updatedAt:          r.updated_at           as string,
  }
}

function mapCreative(r: Record<string, unknown>): Creative {
  return {
    id:              r.id               as string,
    campaignId:      r.campaign_id      as string,
    title:           r.title            as string,
    ctaText:         r.cta_text         as string,
    imageUrl:        r.image_url        as string,
    clickUrl:        r.click_url        as string,
    placement:       r.placement        as Placement,
    reviewStatus:    r.review_status    as ReviewStatus,
    rejectionReason: (r.rejection_reason as string) ?? null,
    reviewedBy:      (r.reviewed_by     as string) ?? null,
    reviewedAt:      (r.reviewed_at     as string) ?? null,
    createdAt:       r.created_at       as string,
  }
}

// ── campaigns ─────────────────────────────────────────────────────────────────

export async function createCampaign(params: {
  advertiserId:        string
  name:                string
  budgetCredits:       number
  dailyBudgetCredits?: number
  startsAt?:           string
  endsAt?:             string
  targeting?:          Record<string, unknown>
}): Promise<Campaign> {
  const { advertiserId, name, budgetCredits, dailyBudgetCredits, startsAt, endsAt, targeting } = params

  const { data, error } = await supabase
    .from('ad_campaigns')
    .insert({
      advertiser_id:        advertiserId,
      name,
      budget_credits:       budgetCredits,
      daily_budget_credits: dailyBudgetCredits ?? null,
      starts_at:            startsAt ?? null,
      ends_at:              endsAt   ?? null,
      targeting:            targeting ?? {},
      status:               'draft',
    })
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to create campaign'), { status: 500 })

  await audit({
    action:     'ad.campaign_created',
    actorType:  'user',
    actorId:    advertiserId,
    targetType: 'campaign',
    targetId:   (data as Record<string, unknown>).id as string,
    after:      { name, budgetCredits },
  })

  return mapCampaign(data as Record<string, unknown>)
}

export async function updateCampaign(campaignId: string, advertiserId: string, patch: {
  name?:               string
  status?:             CampaignStatus
  startsAt?:           string
  endsAt?:             string
  dailyBudgetCredits?: number
  targeting?:          Record<string, unknown>
}): Promise<Campaign> {
  const { data: existing } = await supabase
    .from('ad_campaigns')
    .select('advertiser_id, status')
    .eq('id', campaignId)
    .single()

  if (!existing) throw Object.assign(new Error('Campaign not found'), { status: 404 })

  const e = existing as Record<string, unknown>
  if (e.advertiser_id !== advertiserId) throw Object.assign(new Error('Forbidden'), { status: 403 })
  if (e.status === 'ended') throw Object.assign(new Error('Cannot update an ended campaign'), { status: 422 })

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.name               !== undefined) updates.name                = patch.name
  if (patch.status             !== undefined) updates.status              = patch.status
  if (patch.startsAt           !== undefined) updates.starts_at           = patch.startsAt
  if (patch.endsAt             !== undefined) updates.ends_at             = patch.endsAt
  if (patch.dailyBudgetCredits !== undefined) updates.daily_budget_credits = patch.dailyBudgetCredits
  if (patch.targeting          !== undefined) updates.targeting           = patch.targeting

  const { data, error } = await supabase
    .from('ad_campaigns')
    .update(updates)
    .eq('id', campaignId)
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to update campaign'), { status: 500 })

  await audit({
    action:     'ad.campaign_updated',
    actorType:  'user',
    actorId:    advertiserId,
    targetType: 'campaign',
    targetId:   campaignId,
    after:      patch,
  })

  return mapCampaign(data as Record<string, unknown>)
}

export async function getCampaign(campaignId: string, advertiserId: string): Promise<Campaign> {
  const { data } = await supabase
    .from('ad_campaigns')
    .select('*')
    .eq('id', campaignId)
    .eq('advertiser_id', advertiserId)
    .single()

  if (!data) throw Object.assign(new Error('Campaign not found'), { status: 404 })
  return mapCampaign(data as Record<string, unknown>)
}

export async function listCampaigns(advertiserId: string): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from('ad_campaigns')
    .select('*')
    .eq('advertiser_id', advertiserId)
    .order('created_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapCampaign(r as Record<string, unknown>))
}

// ── creatives ─────────────────────────────────────────────────────────────────

export async function createCreative(params: {
  campaignId:  string
  advertiserId: string
  title:        string
  ctaText:      string
  imageUrl:     string
  clickUrl:     string
  placement:    Placement
}): Promise<Creative> {
  const { campaignId, advertiserId, title, ctaText, imageUrl, clickUrl, placement } = params

  const { data: campaign } = await supabase
    .from('ad_campaigns')
    .select('advertiser_id')
    .eq('id', campaignId)
    .single()

  if (!campaign || (campaign as Record<string, unknown>).advertiser_id !== advertiserId) {
    throw Object.assign(new Error('Campaign not found'), { status: 404 })
  }

  const { data, error } = await supabase
    .from('ad_creatives')
    .insert({ campaign_id: campaignId, title, cta_text: ctaText, image_url: imageUrl, click_url: clickUrl, placement })
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to create creative'), { status: 500 })
  return mapCreative(data as Record<string, unknown>)
}

export async function listCreatives(campaignId: string, advertiserId: string): Promise<Creative[]> {
  const { data: campaign } = await supabase
    .from('ad_campaigns')
    .select('advertiser_id')
    .eq('id', campaignId)
    .single()

  if (!campaign || (campaign as Record<string, unknown>).advertiser_id !== advertiserId) {
    throw Object.assign(new Error('Campaign not found'), { status: 404 })
  }

  const { data, error } = await supabase
    .from('ad_creatives')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapCreative(r as Record<string, unknown>))
}

// ── admin: review ─────────────────────────────────────────────────────────────

export async function approveCreative(creativeId: string, adminId: string): Promise<Creative> {
  const { data, error } = await supabase
    .from('ad_creatives')
    .update({ review_status: 'approved', reviewed_by: adminId, reviewed_at: new Date().toISOString() })
    .eq('id', creativeId)
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Creative not found'), { status: 404 })

  await audit({
    action:     'ad.creative_approved',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'creative',
    targetId:   creativeId,
  })

  return mapCreative(data as Record<string, unknown>)
}

export async function rejectCreative(creativeId: string, adminId: string, reason: string): Promise<Creative> {
  const { data, error } = await supabase
    .from('ad_creatives')
    .update({
      review_status:    'rejected',
      rejection_reason: reason,
      reviewed_by:      adminId,
      reviewed_at:      new Date().toISOString(),
    })
    .eq('id', creativeId)
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Creative not found'), { status: 404 })

  await audit({
    action:     'ad.creative_rejected',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'creative',
    targetId:   creativeId,
    after:      { reason },
  })

  return mapCreative(data as Record<string, unknown>)
}

// ── ad serving ────────────────────────────────────────────────────────────────

export async function serveAd(params: {
  placement:   Placement
  userId?:     string
  contextType?: 'feed' | 'profile' | 'session'
  contextId?:  string
}): Promise<{ creative: Creative; status: string } | null> {
  const { placement, userId, contextType, contextId } = params
  const now = new Date().toISOString()

  // Find eligible approved creative from active campaign with budget remaining
  const { data: candidates } = await supabase
    .from('ad_creatives')
    .select(`
      id, campaign_id, title, cta_text, image_url, click_url, placement, review_status,
      rejection_reason, reviewed_by, reviewed_at, created_at,
      ad_campaigns!inner (
        id, status, budget_credits, spent_credits, daily_budget_credits, daily_spent_credits,
        daily_reset_at, starts_at, ends_at
      )
    `)
    .eq('placement', placement)
    .eq('review_status', 'approved')
    .eq('ad_campaigns.status', 'active')
    .or(`starts_at.is.null,starts_at.lte.${now}`, { foreignTable: 'ad_campaigns' })
    .or(`ends_at.is.null,ends_at.gte.${now}`, { foreignTable: 'ad_campaigns' })
    .limit(20)

  if (!candidates || candidates.length === 0) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // Filter by budget locally (avoid complex SQL for daily reset edge case)
  const eligible = (candidates as Record<string, unknown>[]).filter(row => {
    const c = (row.ad_campaigns as Record<string, unknown>)
    if ((c.spent_credits as number) >= (c.budget_credits as number)) return false
    if (c.daily_budget_credits != null) {
      const resetAt = new Date(c.daily_reset_at as string)
      const dailySpent = resetAt < today ? 0 : (c.daily_spent_credits as number)
      if (dailySpent >= (c.daily_budget_credits as number)) return false
    }
    return true
  })

  if (eligible.length === 0) return null

  // Pick the creative from the campaign with lowest spend ratio (fairest rotation)
  eligible.sort((a, b) => {
    const ca = (a.ad_campaigns as Record<string, unknown>)
    const cb = (b.ad_campaigns as Record<string, unknown>)
    const ratioA = (ca.spent_credits as number) / (ca.budget_credits as number)
    const ratioB = (cb.spent_credits as number) / (cb.budget_credits as number)
    return ratioA - ratioB
  })

  const winner = eligible[0]

  // Atomic budget spend via RPC
  const { data: spendStatus, error } = await supabase.rpc('spend_ad_budget', {
    p_creative_id:  winner.id,
    p_user_id:      userId ?? null,
    p_context_type: contextType ?? null,
    p_context_id:   contextId ?? null,
    p_cost_credits: 1,
  })

  if (error || spendStatus !== 'SUCCESS') return null

  return { creative: mapCreative(winner), status: 'SUCCESS' }
}

// ── admin: list all campaigns ─────────────────────────────────────────────────

export async function adminListCampaigns(params: {
  status?: CampaignStatus
  limit?:  number
  cursor?: string
}): Promise<{ items: Campaign[]; nextCursor: string | null; hasMore: boolean }> {
  const { status, limit = 50, cursor } = params
  const cap = Math.min(limit, 100)

  let q = supabase
    .from('ad_campaigns')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(cap + 1)

  if (status) q = q.eq('status', status)
  if (cursor) q = q.lt('created_at', cursor)

  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const rows    = (data ?? []) as Record<string, unknown>[]
  const hasMore = rows.length > cap
  const page    = rows.slice(0, cap)

  return {
    items:      page.map(mapCampaign),
    nextCursor: hasMore && page.length > 0 ? page[page.length - 1].created_at as string : null,
    hasMore,
  }
}

export async function adminListPendingCreatives(): Promise<Creative[]> {
  const { data, error } = await supabase
    .from('ad_creatives')
    .select('*')
    .eq('review_status', 'pending')
    .order('created_at', { ascending: true })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapCreative(r as Record<string, unknown>))
}
