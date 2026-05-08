import { supabase }                    from '../lib/supabase'
import { audit }                       from '../lib/audit.service'
import { getPlatformConfig }           from '../lib/config'
import { lockWallet, unlockWallet }    from '../payments/wallet.service'
import { enqueueForUser }              from '../notifications/notification.service'

export type PayoutStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'rejected'

export interface Payout {
  id:                    string
  creatorId:             string
  gatewayCode:           string
  amount:                number
  currency:              string
  platformFee:           number | null
  netAmount:             number | null
  status:                PayoutStatus
  gatewayRef:            string | null
  retryCount:            number
  approvedBy:            string | null
  approvedAt:            string | null
  notes:                 string | null
  scheduledAt:           string | null
  processedAt:           string | null
  createdAt:             string
}

function mapRow(r: Record<string, unknown>): Payout {
  return {
    id:           r.id           as string,
    creatorId:    r.creator_id   as string,
    gatewayCode:  r.gateway_code as string,
    amount:       r.amount       as number,
    currency:     r.currency     as string,
    platformFee:  (r.platform_fee as number) ?? null,
    netAmount:    (r.net_amount   as number) ?? null,
    status:       r.status        as PayoutStatus,
    gatewayRef:   (r.gateway_ref  as string) ?? null,
    retryCount:   (r.retry_count  as number) ?? 0,
    approvedBy:   (r.approved_by  as string) ?? null,
    approvedAt:   (r.approved_at  as string) ?? null,
    notes:        (r.notes        as string) ?? null,
    scheduledAt:  (r.scheduled_at as string) ?? null,
    processedAt:  (r.processed_at as string) ?? null,
    createdAt:    r.created_at    as string,
  }
}

const PAYOUT_FEE_FLAT_USD = 1.00

// ── request ───────────────────────────────────────────────────────────────────

export async function requestPayout(params: {
  creatorId:    string
  gatewayCode:  string
  amountUsd:    number
  currency?:    string
}): Promise<Payout> {
  const { creatorId, gatewayCode, amountUsd, currency = 'USD' } = params

  const minPayout = await getPlatformConfig('platform.min_payout_usd')

  if (amountUsd < minPayout) {
    throw Object.assign(
      new Error(`Minimum payout is $${minPayout}`),
      { status: 422, code: 'BELOW_MINIMUM' }
    )
  }

  // Ensure no pending/processing payout already exists
  const { data: existing } = await supabase
    .from('payouts')
    .select('id, status')
    .eq('creator_id', creatorId)
    .in('status', ['pending', 'processing'])
    .limit(1)
    .maybeSingle()

  if (existing) {
    throw Object.assign(new Error('A payout is already pending or processing'), {
      status: 409,
      code:   'PAYOUT_IN_PROGRESS',
    })
  }

  const platformFee = PAYOUT_FEE_FLAT_USD
  const netAmount   = amountUsd - platformFee

  // Insert payout record first (generates ID for lock)
  const { data: payout, error } = await supabase
    .from('payouts')
    .insert({
      creator_id:   creatorId,
      gateway_code: gatewayCode,
      amount:       amountUsd,
      currency,
      platform_fee: platformFee,
      net_amount:   netAmount,
      status:       'pending',
      min_payout_snapshot: minPayout,
    })
    .select('*')
    .single()

  if (error || !payout) throw Object.assign(new Error('Failed to create payout'), { status: 500 })

  const p = payout as Record<string, unknown>

  // Lock the amount from creator's payable balance
  const lockResult = await lockWallet(creatorId, amountUsd, p.id as string)
  if (!lockResult.success) {
    // Rollback: delete the just-created payout record
    await supabase.from('payouts').delete().eq('id', p.id as string)
    throw Object.assign(new Error(lockResult.error ?? 'Insufficient payable balance'), {
      status: 422,
      code:   'INSUFFICIENT_BALANCE',
    })
  }

  await audit({
    action:     'payout.requested',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'payout',
    targetId:   p.id as string,
    after:      { amountUsd, gatewayCode, netAmount, platformFee },
  })

  return mapRow(p)
}

// ── list ──────────────────────────────────────────────────────────────────────

export async function listPayouts(creatorId: string): Promise<Payout[]> {
  const { data, error } = await supabase
    .from('payouts')
    .select('*')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapRow(r as Record<string, unknown>))
}

export async function getPayout(payoutId: string, creatorId: string): Promise<Payout> {
  const { data } = await supabase
    .from('payouts')
    .select('*')
    .eq('id', payoutId)
    .eq('creator_id', creatorId)
    .single()

  if (!data) throw Object.assign(new Error('Payout not found'), { status: 404 })
  return mapRow(data as Record<string, unknown>)
}

// ── admin: approve ────────────────────────────────────────────────────────────

export async function approvePayout(payoutId: string, adminId: string, notes?: string): Promise<Payout> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('*')
    .eq('id', payoutId)
    .single()

  if (!payout) throw Object.assign(new Error('Payout not found'), { status: 404 })

  const p = payout as Record<string, unknown>
  if (p.status !== 'pending') {
    throw Object.assign(new Error(`Cannot approve payout in status: ${p.status}`), { status: 422, code: 'INVALID_STATUS' })
  }

  const { data: updated, error } = await supabase
    .from('payouts')
    .update({
      status:      'processing',
      approved_by: adminId,
      approved_at: new Date().toISOString(),
      notes:       notes ?? null,
    })
    .eq('id', payoutId)
    .select('*')
    .single()

  if (error || !updated) throw Object.assign(new Error('Approve failed'), { status: 500 })

  await audit({
    action:     'payout.approved',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'payout',
    targetId:   payoutId,
    before:     { status: 'pending' },
    after:      { status: 'processing', notes },
  })

  // Fire-and-forget: notify creator their payout was approved
  const creatorId = p.creator_id as string
  enqueueForUser({ userId: creatorId, type: 'payout_update', data: { payoutId, status: 'processing' } }).catch(() => {})

  return mapRow(updated as Record<string, unknown>)
}

// ── admin: reject ─────────────────────────────────────────────────────────────

export async function rejectPayout(payoutId: string, adminId: string, notes: string): Promise<Payout> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('*')
    .eq('id', payoutId)
    .single()

  if (!payout) throw Object.assign(new Error('Payout not found'), { status: 404 })

  const p = payout as Record<string, unknown>
  if (p.status !== 'pending') {
    throw Object.assign(new Error(`Cannot reject payout in status: ${p.status}`), { status: 422, code: 'INVALID_STATUS' })
  }

  const { data: updated, error } = await supabase
    .from('payouts')
    .update({
      status: 'rejected',
      notes:  notes,
    })
    .eq('id', payoutId)
    .select('*')
    .single()

  if (error || !updated) throw Object.assign(new Error('Reject failed'), { status: 500 })

  // Refund the locked amount
  await unlockWallet(p.creator_id as string, p.amount as number, payoutId, false)

  await audit({
    action:     'payout.rejected',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'payout',
    targetId:   payoutId,
    before:     { status: 'pending' },
    after:      { status: 'rejected', notes },
  })

  return mapRow(updated as Record<string, unknown>)
}

// ── admin: retry failed ───────────────────────────────────────────────────────

export async function retryPayout(payoutId: string, adminId: string): Promise<Payout> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('*')
    .eq('id', payoutId)
    .single()

  if (!payout) throw Object.assign(new Error('Payout not found'), { status: 404 })

  const p = payout as Record<string, unknown>
  if (p.status !== 'failed') {
    throw Object.assign(new Error('Only failed payouts can be retried'), { status: 422, code: 'INVALID_STATUS' })
  }
  if ((p.retry_count as number) >= 3) {
    throw Object.assign(new Error('Maximum retry count (3) reached'), { status: 422, code: 'MAX_RETRIES' })
  }

  const { data: updated, error } = await supabase
    .from('payouts')
    .update({
      status:      'processing',
      retry_count: (p.retry_count as number) + 1,
    })
    .eq('id', payoutId)
    .select('*')
    .single()

  if (error || !updated) throw Object.assign(new Error('Retry failed'), { status: 500 })

  await audit({
    action:     'payout.retried',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'payout',
    targetId:   payoutId,
    before:     { status: 'failed' },
    after:      { status: 'processing', retryCount: (p.retry_count as number) + 1 },
  })

  return mapRow(updated as Record<string, unknown>)
}

// ── webhook: complete / fail (called from webhook handler) ────────────────────

export async function completePayout(payoutId: string, gatewayRef: string): Promise<void> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('creator_id, amount, status')
    .eq('id', payoutId)
    .single()

  if (!payout) return
  const p = payout as Record<string, unknown>
  if (p.status !== 'processing') return

  await supabase.from('payouts').update({
    status:       'completed',
    gateway_ref:  gatewayRef,
    processed_at: new Date().toISOString(),
  }).eq('id', payoutId)

  await unlockWallet(p.creator_id as string, p.amount as number, payoutId, true)

  await audit({
    action:     'payout.completed',
    actorType:  'webhook',
    targetType: 'payout',
    targetId:   payoutId,
    after:      { gatewayRef, status: 'completed' },
  })
}

export async function failPayout(payoutId: string, errorMessage: string): Promise<void> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('creator_id, amount, status')
    .eq('id', payoutId)
    .single()

  if (!payout) return
  const p = payout as Record<string, unknown>
  if (p.status !== 'processing') return

  await supabase.from('payouts').update({
    status:        'failed',
    error_message: errorMessage,
  }).eq('id', payoutId)

  // Keep locked — admin can retry or will manually refund via reject
  await audit({
    action:     'payout.failed',
    actorType:  'webhook',
    targetType: 'payout',
    targetId:   payoutId,
    after:      { errorMessage, status: 'failed' },
  })
}
