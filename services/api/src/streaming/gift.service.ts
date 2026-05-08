import { supabase }        from '../lib/supabase'
import { audit }           from '../lib/audit.service'
import { enqueueForUser }  from '../notifications/notification.service'

export interface GiftCatalogItem {
  id:               string
  name:             string
  slug:             string
  iconUrl:          string | null
  creditsCost:      number
  creatorCreditPct: number
  sortOrder:        number
}

export interface GiftResult {
  transactionId:      string
  creditsSpent:       number
  creatorCutCredits:  number
  platformCutCredits: number
}

// ── getGiftCatalog ────────────────────────────────────────────────────────────

export async function getGiftCatalog(): Promise<GiftCatalogItem[]> {
  const { data, error } = await supabase
    .from('gift_catalog')
    .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  if (error) throw new Error(error.message)

  return (data ?? []).map(r => ({
    id:               r.id               as string,
    name:             r.name             as string,
    slug:             r.slug             as string,
    iconUrl:          r.icon_url         as string | null,
    creditsCost:      r.credits_cost     as number,
    creatorCreditPct: r.creator_credit_pct as number,
    sortOrder:        r.sort_order       as number,
  }))
}

// ── sendGift ──────────────────────────────────────────────────────────────────
// All wallet mutations happen inside the send_gift DB function — single atomic
// transaction. The service layer only interprets the result and fires the audit.

export async function sendGift(params: {
  senderId:  string
  creatorId: string
  sessionId: string
  giftId:    string
}): Promise<GiftResult> {
  const { senderId, creatorId, sessionId, giftId } = params

  const { data, error } = await supabase.rpc('send_gift', {
    p_sender_id:  senderId,
    p_creator_id: creatorId,
    p_session_id: sessionId,
    p_gift_id:    giftId,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const result = data as Record<string, unknown>

  switch (result.status as string) {
    case 'SELF_GIFT':
      throw Object.assign(new Error('You cannot send gifts to yourself'), { status: 422, code: 'SELF_GIFT' })
    case 'SESSION_NOT_FOUND':
      throw Object.assign(new Error('Session not found'), { status: 404, code: 'SESSION_NOT_FOUND' })
    case 'SESSION_NOT_LIVE':
      throw Object.assign(new Error('Gifts can only be sent to live sessions'), { status: 422, code: 'SESSION_NOT_LIVE' })
    case 'GIFT_NOT_FOUND':
      throw Object.assign(new Error('Gift not found'), { status: 404, code: 'GIFT_NOT_FOUND' })
    case 'GIFT_INACTIVE':
      throw Object.assign(new Error('This gift is no longer available'), { status: 422, code: 'GIFT_INACTIVE' })
    case 'INSUFFICIENT_BALANCE':
      throw Object.assign(new Error('Insufficient credits'), { status: 422, code: 'INSUFFICIENT_BALANCE' })
  }

  const giftResult: GiftResult = {
    transactionId:      result.transactionId      as string,
    creditsSpent:       result.creditsSpent        as number,
    creatorCutCredits:  result.creatorCutCredits   as number,
    platformCutCredits: result.platformCutCredits  as number,
  }

  await audit({
    action:     'stream.gift_sent',
    actorType:  'user',
    actorId:    senderId,
    targetType: 'live_session',
    targetId:   sessionId,
    after:      { giftId, creatorId, ...giftResult },
  })

  // Notify the creator — fire-and-forget, never blocks the gift response
  enqueueForUser({
    userId: creatorId,
    type:   'new_gift',
    data:   { actor: senderId, sessionId },
  }).catch(() => {})

  return giftResult
}

// ── getSessionGifts ───────────────────────────────────────────────────────────

export async function getSessionGifts(sessionId: string, limit = 50): Promise<unknown[]> {
  const { data, error } = await supabase
    .from('gift_transactions')
    .select(`
      id, credits_spent, creator_cut_credits, sent_at,
      gift_catalog:gift_id ( name, slug, icon_url, credits_cost ),
      profiles:sender_id ( display_name, username, avatar_url )
    `)
    .eq('session_id', sessionId)
    .order('sent_at', { ascending: false })
    .limit(limit)

  if (error) throw new Error(error.message)
  return data ?? []
}
