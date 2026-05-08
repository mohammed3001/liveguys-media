import { supabase } from '../lib/supabase'
import { audit, AuditAction } from '../lib/audit.service'

// ─── State Machine ───────────────────────────────────────────────────────────

export type TxStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'refunded' | 'disputed'

/*
 * Transaction lifecycle:
 *
 * pending ──► processing ──► completed ──► refunded
 *    │             │                   └──► disputed ──► completed
 *    │             └────────► failed ──► processing (retry)
 *    └────────────────────► failed
 */
const TRANSITIONS: Record<TxStatus, TxStatus[]> = {
  pending:    ['processing', 'failed'],
  processing: ['completed', 'failed'],
  completed:  ['refunded', 'disputed'],
  failed:     ['processing'],
  refunded:   [],
  disputed:   ['refunded', 'completed'],
}

const STATUS_TO_AUDIT: Partial<Record<TxStatus, AuditAction>> = {
  pending:    'payment.initiated',
  processing: 'payment.processing',
  completed:  'payment.completed',
  failed:     'payment.failed',
  refunded:   'payment.refunded',
  disputed:   'payment.disputed',
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CreateTxParams {
  userId: string
  creatorId?: string
  gatewayCode: string
  operationType: string
  amount: number
  currency: string
  metadata?: Record<string, unknown>
}

export interface TransitionParams {
  transactionId: string
  newStatus: TxStatus
  gatewayRef?: string
  errorMessage?: string
  webhookReceivedAt?: string
}

// ─── Create ──────────────────────────────────────────────────────────────────

export async function createTransaction(params: CreateTxParams): Promise<string> {
  const { data, error } = await supabase
    .from('payment_transactions')
    .insert({
      user_id:        params.userId,
      creator_id:     params.creatorId,
      gateway_code:   params.gatewayCode,
      operation_type: params.operationType,
      amount:         params.amount,
      currency:       params.currency,
      status:         'pending',
      metadata:       params.metadata ?? {},
    })
    .select('id')
    .single()

  if (error || !data) throw new Error(`createTransaction failed: ${error?.message}`)

  await audit({
    action:     'payment.initiated',
    actorType:  'user',
    actorId:    params.userId,
    targetType: 'transaction',
    targetId:   data.id,
    after: {
      amount:    params.amount,
      currency:  params.currency,
      gateway:   params.gatewayCode,
      operation: params.operationType,
    },
  })

  return data.id
}

// ─── Transition ───────────────────────────────────────────────────────────────

export async function transitionTransaction(params: TransitionParams): Promise<void> {
  const { transactionId, newStatus } = params

  const { data: tx } = await supabase
    .from('payment_transactions')
    .select('status, user_id, amount, currency, operation_type, net_amount')
    .eq('id', transactionId)
    .single()

  if (!tx) throw new Error(`Transaction ${transactionId} not found`)

  const from = tx.status as TxStatus
  if (!TRANSITIONS[from]?.includes(newStatus)) {
    throw new Error(`Illegal transition: ${from} → ${newStatus} for tx ${transactionId}`)
  }

  const patch: Record<string, unknown> = {
    status:     newStatus,
    updated_at: new Date().toISOString(),
  }
  if (params.gatewayRef)         patch.gateway_ref           = params.gatewayRef
  if (params.errorMessage)       patch.error_message         = params.errorMessage
  if (params.webhookReceivedAt)  patch.webhook_received_at   = params.webhookReceivedAt
  if (newStatus === 'completed') patch.reconciled_at          = new Date().toISOString()

  const { error } = await supabase
    .from('payment_transactions')
    .update(patch)
    .eq('id', transactionId)

  if (error) throw new Error(`transitionTransaction failed: ${error.message}`)

  const action = STATUS_TO_AUDIT[newStatus]
  if (action) {
    await audit({
      action,
      actorType:  'system',
      targetType: 'transaction',
      targetId:   transactionId,
      before:     { status: from },
      after:      { status: newStatus, gatewayRef: params.gatewayRef, error: params.errorMessage },
    })
  }
}

// ─── Fetch ────────────────────────────────────────────────────────────────────

export async function getTransaction(transactionId: string) {
  const { data } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('id', transactionId)
    .single()
  return data
}
