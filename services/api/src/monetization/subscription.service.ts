import { supabase }          from '../lib/supabase'
import { audit }             from '../lib/audit.service'
import { getPlatformConfig } from '../lib/config'
import { enqueueForUser }    from '../notifications/notification.service'

export interface Subscription {
  id:                 string
  subscriberId:       string
  creatorId:          string
  tierId:             string | null
  status:             'active' | 'cancelled' | 'past_due' | 'expired'
  priceCredits:       number | null
  platformFeePct:     number
  nextRenewal:        string | null
  gracePeriodEndsAt:  string | null
  cancelledAt:        string | null
  renewedCount:       number
}

function mapRow(r: Record<string, unknown>): Subscription {
  return {
    id:                r.id                   as string,
    subscriberId:      r.subscriber_id        as string,
    creatorId:         r.creator_id           as string,
    tierId:            (r.tier_id             as string) ?? null,
    status:            r.status               as Subscription['status'],
    priceCredits:      (r.price_credits       as number) ?? null,
    platformFeePct:    r.platform_fee_pct     as number,
    nextRenewal:       (r.next_renewal        as string) ?? null,
    gracePeriodEndsAt: (r.grace_period_ends_at as string) ?? null,
    cancelledAt:       (r.cancelled_at        as string) ?? null,
    renewedCount:      r.renewed_count        as number,
  }
}

// ── subscribe ─────────────────────────────────────────────────────────────────

export async function subscribe(subscriberId: string, creatorId: string, tierId: string): Promise<Subscription> {
  const { data: tier } = await supabase
    .from('creator_subscription_tiers')
    .select('id, price_credits')
    .eq('id', tierId)
    .eq('creator_id', creatorId)
    .eq('is_active', true)
    .single()

  if (!tier) throw Object.assign(new Error('Tier not found or inactive'), { status: 404 })

  const feePct = await getPlatformConfig('platform.subscription_fee_pct')
  const t = tier as Record<string, unknown>

  const { data, error } = await supabase.rpc('subscribe_credits', {
    p_subscriber_id:    subscriberId,
    p_creator_id:       creatorId,
    p_tier_id:          tierId,
    p_price_credits:    t.price_credits as number,
    p_platform_fee_pct: feePct,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const result = data as Record<string, unknown>

  switch (result.status) {
    case 'SELF_SUBSCRIBE':
      throw Object.assign(new Error('Cannot subscribe to yourself'), { status: 422, code: 'SELF_SUBSCRIBE' })
    case 'ALREADY_SUBSCRIBED':
      throw Object.assign(new Error('Already subscribed'), { status: 409, code: 'ALREADY_SUBSCRIBED' })
    case 'INSUFFICIENT_BALANCE':
      throw Object.assign(new Error('Insufficient credits'), { status: 422, code: 'INSUFFICIENT_BALANCE' })
    case 'SUCCESS': {
      const action = result.eventType === 'reactivated' ? 'subscription.reactivated' : 'subscription.created'
      await audit({
        action,
        actorType:  'user',
        actorId:    subscriberId,
        targetType: 'subscription',
        targetId:   result.subscriptionId as string,
        after: {
          creatorId,
          tierId,
          priceCredits: t.price_credits,
          creatorCut:   result.creatorCut,
          platformCut:  result.platformCut,
        },
      })
      // Fire-and-forget: notify the creator of new subscriber
      enqueueForUser({ userId: creatorId, type: 'new_subscriber', data: { actor: subscriberId } }).catch(() => {})

      // Fetch the updated subscription row to return full shape
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('id', result.subscriptionId as string)
        .single()
      return mapRow(sub as Record<string, unknown>)
    }
    default:
      throw Object.assign(new Error('Subscription failed'), { status: 500 })
  }
}

// ── cancel ────────────────────────────────────────────────────────────────────

export async function cancelSubscription(subscriberId: string, creatorId: string): Promise<Subscription> {
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('subscriber_id', subscriberId)
    .eq('creator_id', creatorId)
    .single()

  if (!sub) throw Object.assign(new Error('Subscription not found'), { status: 404 })

  const s = sub as Record<string, unknown>
  if (s.status === 'cancelled') throw Object.assign(new Error('Already cancelled'), { status: 409, code: 'ALREADY_CANCELLED' })
  if (s.status === 'expired')   throw Object.assign(new Error('Subscription expired'), { status: 422, code: 'SUBSCRIPTION_EXPIRED' })

  const { data: updated, error } = await supabase
    .from('subscriptions')
    .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
    .eq('id', s.id as string)
    .eq('subscriber_id', subscriberId)
    .select('*')
    .single()

  if (error || !updated) throw Object.assign(new Error('Cancel failed'), { status: 500 })

  await supabase.from('subscription_events').insert({
    subscription_id: s.id,
    event_type:      'cancelled',
    amount_credits:  0,
    platform_cut:    0,
    creator_cut:     0,
    triggered_by:    'user',
  })

  await audit({
    action:     'subscription.cancelled',
    actorType:  'user',
    actorId:    subscriberId,
    targetType: 'subscription',
    targetId:   s.id as string,
    after:      { creatorId },
  })

  return mapRow(updated as Record<string, unknown>)
}

// ── list ──────────────────────────────────────────────────────────────────────

export async function listSubscriptions(subscriberId: string): Promise<Subscription[]> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('subscriber_id', subscriberId)
    .order('created_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapRow(r as Record<string, unknown>))
}

// ── entitlement check ─────────────────────────────────────────────────────────

export async function checkSubscriptionAccess(subscriberId: string, creatorId: string): Promise<boolean> {
  const now = new Date().toISOString()

  const { data } = await supabase
    .from('subscriptions')
    .select('status, next_renewal, grace_period_ends_at')
    .eq('subscriber_id', subscriberId)
    .eq('creator_id', creatorId)
    .in('status', ['active', 'cancelled', 'past_due'])
    .limit(1)
    .maybeSingle()

  if (!data) return false

  const s = data as Record<string, unknown>

  if (s.status === 'past_due') {
    return s.grace_period_ends_at != null && (s.grace_period_ends_at as string) > now
  }

  return s.next_renewal != null && (s.next_renewal as string) > now
}

// ── internal: renew due (called by worker) ────────────────────────────────────

export async function renewDueSubscriptions(): Promise<{ renewed: number; failed: number; expired: number }> {
  const now = new Date().toISOString()

  // Find subscriptions due for renewal or grace expiry
  const { data: due } = await supabase
    .from('subscriptions')
    .select('id, status, next_renewal, grace_period_ends_at')
    .or(`and(status.eq.active,next_renewal.lte.${now}),status.eq.past_due`)
    .limit(200)

  const rows = (due ?? []) as Record<string, unknown>[]

  const outcomes = await Promise.allSettled(
    rows.map(r => supabase.rpc('renew_subscription', { p_subscription_id: r.id as string }))
  )

  let renewed = 0, failed = 0, expired = 0

  for (const outcome of outcomes) {
    if (outcome.status === 'rejected') { failed++; continue }
    const result = (outcome.value.data) as Record<string, unknown> | null
    switch (result?.status) {
      case 'RENEWED':        renewed++; break
      case 'RENEWAL_FAILED': failed++;  break
      case 'GRACE_EXPIRED':  expired++; break
    }
  }

  return { renewed, failed, expired }
}
