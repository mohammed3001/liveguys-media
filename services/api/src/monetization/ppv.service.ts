import { supabase }          from '../lib/supabase'
import { audit }             from '../lib/audit.service'
import { getPlatformConfig } from '../lib/config'

export interface PpvPurchase {
  id:                  string
  buyerId:             string
  contentType:         'post' | 'session'
  contentId:           string
  creatorId:           string
  priceCredits:        number
  platformCutCredits:  number
  creatorCutCredits:   number
  purchasedAt:         string
  expiresAt:           string | null
}

function mapRow(r: Record<string, unknown>): PpvPurchase {
  return {
    id:                 r.id                   as string,
    buyerId:            r.buyer_id             as string,
    contentType:        r.content_type         as PpvPurchase['contentType'],
    contentId:          r.content_id           as string,
    creatorId:          r.creator_id           as string,
    priceCredits:       r.price_credits        as number,
    platformCutCredits: r.platform_cut_credits as number,
    creatorCutCredits:  r.creator_cut_credits  as number,
    purchasedAt:        r.purchased_at         as string,
    expiresAt:          (r.expires_at          as string) ?? null,
  }
}

// ── purchase ──────────────────────────────────────────────────────────────────

export async function purchasePpv(params: {
  buyerId:     string
  contentType: 'post' | 'session'
  contentId:   string
}): Promise<PpvPurchase> {
  const { buyerId, contentType, contentId } = params

  // Fetch content price + creator
  let priceCredits: number
  let creatorId:    string

  if (contentType === 'post') {
    const { data: post } = await supabase
      .from('posts')
      .select('creator_id, visibility, price')
      .eq('id', contentId)
      .single()
    if (!post) throw Object.assign(new Error('Post not found'), { status: 404 })
    const p = post as Record<string, unknown>
    if (p.visibility !== 'ppv') throw Object.assign(new Error('Post is not PPV'), { status: 422, code: 'NOT_PPV' })
    if (!p.price)     throw Object.assign(new Error('Post has no price set'), { status: 422, code: 'NO_PRICE' })
    const creditsPerUsd = await getPlatformConfig('platform.credits_per_usd')
    priceCredits = Math.round((p.price as number) * creditsPerUsd)
    creatorId    = p.creator_id as string
  } else {
    const { data: session } = await supabase
      .from('live_sessions')
      .select('creator_id, ppv_price_credits, status')
      .eq('id', contentId)
      .single()
    if (!session) throw Object.assign(new Error('Session not found'), { status: 404 })
    const s = session as Record<string, unknown>
    if (!s.ppv_price_credits) throw Object.assign(new Error('Session is not PPV'), { status: 422, code: 'NOT_PPV' })
    if (s.status !== 'live')  throw Object.assign(new Error('Session is not live'), { status: 422, code: 'SESSION_NOT_LIVE' })
    priceCredits = s.ppv_price_credits as number
    creatorId    = s.creator_id as string
  }

  const feePct = await getPlatformConfig('platform.ppv_fee_pct')

  const { data: status, error } = await supabase.rpc('purchase_ppv', {
    p_buyer_id:         buyerId,
    p_content_type:     contentType,
    p_content_id:       contentId,
    p_creator_id:       creatorId,
    p_price_credits:    priceCredits,
    p_platform_fee_pct: feePct,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  switch (status as string) {
    case 'SELF_PURCHASE':
      throw Object.assign(new Error('Cannot purchase your own content'), { status: 422, code: 'SELF_PURCHASE' })
    case 'ALREADY_PURCHASED':
      throw Object.assign(new Error('Already purchased'), { status: 409, code: 'ALREADY_PURCHASED' })
    case 'INSUFFICIENT_BALANCE':
      throw Object.assign(new Error('Insufficient credits'), { status: 422, code: 'INSUFFICIENT_BALANCE' })
  }

  // Fetch the created purchase row
  const { data: purchase } = await supabase
    .from('ppv_purchases')
    .select('*')
    .eq('buyer_id', buyerId)
    .eq('content_type', contentType)
    .eq('content_id', contentId)
    .single()

  if (!purchase) throw Object.assign(new Error('Purchase record missing'), { status: 500 })

  await audit({
    action:     'ppv.purchased',
    actorType:  'user',
    actorId:    buyerId,
    targetType: contentType,
    targetId:   contentId,
    after:      { creatorId, priceCredits, contentType },
  })

  return mapRow(purchase as Record<string, unknown>)
}

// ── check access ──────────────────────────────────────────────────────────────

export async function checkPpvAccess(
  buyerId:     string,
  contentType: 'post' | 'session',
  contentId:   string
): Promise<boolean> {
  const now = new Date().toISOString()
  const { data } = await supabase
    .from('ppv_purchases')
    .select('id, expires_at')
    .eq('buyer_id', buyerId)
    .eq('content_type', contentType)
    .eq('content_id', contentId)
    .limit(1)
    .maybeSingle()

  if (!data) return false
  const r = data as Record<string, unknown>
  return r.expires_at == null || (r.expires_at as string) > now
}

// ── list purchases ────────────────────────────────────────────────────────────

export async function listPurchases(buyerId: string): Promise<PpvPurchase[]> {
  const { data, error } = await supabase
    .from('ppv_purchases')
    .select('*')
    .eq('buyer_id', buyerId)
    .order('purchased_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapRow(r as Record<string, unknown>))
}
