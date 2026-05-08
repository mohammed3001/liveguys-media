import type { WebhookEvent } from '@liveguys/payment-types'
import { TransactionStatus, GatewayCode } from '@liveguys/payment-types'
import { getAdapter } from './gateway-router'
import { transitionTransaction, getTransaction } from './transaction.service'
import { creditWallet } from './wallet.service'
import { completePayout, failPayout } from '../monetization/payout.service'
import { supabase } from '../lib/supabase'
import { audit } from '../lib/audit.service'

export async function handleWebhook(
  gatewayCode: string,
  payload: unknown,
  signature: string
): Promise<void> {
  const code = gatewayCode as GatewayCode
  const adapter = getAdapter(code)
  const payloadHash = await sha256(payload)

  // Always log the raw webhook before any processing
  const { data: webhookLog } = await supabase
    .from('payment_webhooks')
    .insert({ gateway_code: code, raw_payload: payload, payload_hash: payloadHash })
    .select('id')
    .single()

  await audit({
    action:     'webhook.received',
    actorType:  'webhook',
    targetType: 'gateway',
    targetId:   code,
    after:      { payloadHash },
  })

  try {
    const event: WebhookEvent = await adapter.verify(payload, signature)
    await processWebhookEvent(event)

    if (webhookLog) {
      await supabase
        .from('payment_webhooks')
        .update({ is_processed: true, transaction_id: event.transactionId })
        .eq('id', webhookLog.id)
    }

    await audit({
      action:     'webhook.processed',
      actorType:  'webhook',
      targetType: 'transaction',
      targetId:   event.transactionId,
      after:      { status: event.status, gatewayRef: event.gatewayRef },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[webhook:${code}] processing failed:`, message)

    if (webhookLog) {
      await supabase
        .from('payment_webhooks')
        .update({ error_message: message })
        .eq('id', webhookLog.id)
    }

    await audit({
      action:     'webhook.failed',
      actorType:  'webhook',
      targetType: 'gateway',
      targetId:   code,
      after:      { error: message, payloadHash },
    })

    throw err
  }
}

async function processWebhookEvent(event: WebhookEvent): Promise<void> {
  // Check if this webhook is for a payout disbursement (not a payment collection).
  // Payout webhooks are identified by gatewayRef matching a payout row — they have
  // no corresponding row in the transactions table.
  if (event.gatewayRef) {
    const { data: payout } = await supabase
      .from('payouts')
      .select('id, status')
      .eq('gateway_ref', event.gatewayRef)
      .maybeSingle()

    if (payout && (payout as Record<string, unknown>).status === 'processing') {
      const p = payout as Record<string, unknown>
      if (event.status === TransactionStatus.COMPLETED) {
        await completePayout(p.id as string, event.gatewayRef)
      } else if (event.status === TransactionStatus.FAILED) {
        await failPayout(p.id as string, 'Payment gateway reported failure')
      }
      // Payout webhook handled — no transaction row to update
      return
    }
  }

  // Map payment-types TransactionStatus to our DB TxStatus
  const statusMap: Record<string, string> = {
    [TransactionStatus.COMPLETED]:  'completed',
    [TransactionStatus.FAILED]:     'failed',
    [TransactionStatus.PROCESSING]: 'processing',
    [TransactionStatus.REFUNDED]:   'refunded',
  }

  const dbStatus = statusMap[event.status]
  if (!dbStatus) throw new Error(`Unknown webhook status: ${event.status}`)

  await transitionTransaction({
    transactionId:      event.transactionId,
    newStatus:          dbStatus as 'completed' | 'failed' | 'processing' | 'refunded',
    gatewayRef:         event.gatewayRef,
    webhookReceivedAt:  new Date().toISOString(),
  })

  if (event.status === TransactionStatus.COMPLETED) {
    await onPaymentCompleted(event)
  }
}

async function onPaymentCompleted(event: WebhookEvent): Promise<void> {
  const tx = await getTransaction(event.transactionId)
  if (!tx) return

  // Fetch credits_per_usd and commission from app_config
  const [{ data: creditsConfig }, { data: commissionConfig }] = await Promise.all([
    supabase.from('app_config').select('value').eq('key', 'platform.credits_per_usd').single(),
    supabase.from('app_config').select('value').eq('key', 'platform.commission_pct').single(),
  ])
  const creditsPerUsd = Number((creditsConfig?.value as string)  ?? '100')
  const commissionPct = Number((commissionConfig?.value as string) ?? '15')

  if (tx.operation_type === 'topup') {
    // Use tx.amount (the paid amount); net_amount is not guaranteed to be set by all adapters
    const creditsToAdd = Math.floor((tx.amount as number) * creditsPerUsd)
    await creditWallet(tx.user_id, creditsToAdd, 'credits', 'topup_completed')
  }

  if (tx.operation_type === 'subscription' && tx.creator_id) {
    const platformFee = tx.amount * (commissionPct / 100)
    const creatorEarning = tx.amount - platformFee
    await creditWallet(tx.creator_id, creatorEarning, 'payable_usd', `subscription_from_${tx.user_id}`)
  }

  if (tx.operation_type === 'ppv' && tx.creator_id) {
    const platformFee = tx.amount * (commissionPct / 100)
    const creatorEarning = tx.amount - platformFee
    await creditWallet(tx.creator_id, creatorEarning, 'payable_usd', `ppv_from_${tx.user_id}`)
  }

  if (tx.operation_type === 'tip' && tx.creator_id) {
    const platformFee = tx.amount * (commissionPct / 100)
    const creatorEarning = tx.amount - platformFee
    await creditWallet(tx.creator_id, creatorEarning, 'payable_usd', `tip_from_${tx.user_id}`)
  }
}

async function sha256(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const buf   = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}
