import { supabase } from '../lib/supabase'
import { audit } from '../lib/audit.service'

export type WalletType = 'credits' | 'payable_usd'

export interface DebitResult {
  success: boolean
  newBalance: number
  error?: string
}

export interface WalletSnapshot {
  balance_credits: number
  balance_payable_usd: number
  locked_balance: number
}

// Atomic debit via DB function (row-level lock, no race condition)
export async function debitWallet(
  userId: string,
  amount: number,
  type: WalletType,
  reason: string,
  actorId?: string
): Promise<DebitResult> {
  const { data, error } = await supabase.rpc('wallet_debit', {
    p_user_id: userId,
    p_amount: amount,
    p_type: type,
  })

  if (error) {
    await audit({
      action: 'wallet.debited',
      actorType: 'system',
      actorId,
      targetType: 'wallet',
      targetId: userId,
      after: { success: false, error: error.message, amount, type, reason },
    })
    return { success: false, newBalance: 0, error: error.message }
  }

  const row = (data as Array<{ success: boolean; new_balance: number; error_msg: string | null }>)[0]

  await audit({
    action: 'wallet.debited',
    actorType: actorId ? 'user' : 'system',
    actorId,
    targetType: 'wallet',
    targetId: userId,
    after: {
      success: row.success,
      newBalance: row.new_balance,
      amount,
      type,
      reason,
      error: row.error_msg,
    },
  })

  return {
    success: row.success,
    newBalance: Number(row.new_balance),
    error: row.error_msg ?? undefined,
  }
}

// Atomic credit via DB function (upserts wallet row)
export async function creditWallet(
  userId: string,
  amount: number,
  type: WalletType,
  reason: string,
  actorId?: string
): Promise<number> {
  const { data: newBalance, error } = await supabase.rpc('wallet_credit', {
    p_user_id: userId,
    p_amount: amount,
    p_type: type,
  })

  if (error) throw new Error(`wallet_credit failed: ${error.message}`)

  await audit({
    action: 'wallet.credited',
    actorType: actorId ? 'user' : 'system',
    actorId,
    targetType: 'wallet',
    targetId: userId,
    after: { newBalance, amount, type, reason },
  })

  return Number(newBalance)
}

export async function getWallet(userId: string): Promise<WalletSnapshot | null> {
  const { data } = await supabase
    .from('wallets')
    .select('balance_credits, balance_payable_usd, locked_balance')
    .eq('user_id', userId)
    .single()
  return data
}

// Ensure wallet row exists (idempotent)
export async function ensureWallet(userId: string): Promise<void> {
  await supabase
    .from('wallets')
    .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
}

export interface LockResult {
  success: boolean
  error?: string
}

// Moves balance_payable_usd → locked_balance for payout escrow.
export async function lockWallet(
  creatorId: string,
  amount: number,
  payoutId: string
): Promise<LockResult> {
  const { data, error } = await supabase.rpc('lock_for_payout', {
    p_creator_id: creatorId,
    p_amount:     amount,
    p_payout_id:  payoutId,
  })

  if (error) return { success: false, error: error.message }

  const row = (data as Array<{ success: boolean; error_msg: string | null }>)[0]

  await audit({
    action:     'wallet.locked',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'wallet',
    targetId:   creatorId,
    after:      { success: row.success, amount, payoutId, error: row.error_msg },
  })

  return { success: row.success, error: row.error_msg ?? undefined }
}

// Releases a payout lock: success=true removes locked funds, success=false refunds them.
export async function unlockWallet(
  creatorId: string,
  amount: number,
  payoutId: string,
  success: boolean
): Promise<void> {
  await supabase.rpc('release_payout_lock', {
    p_creator_id: creatorId,
    p_amount:     amount,
    p_payout_id:  payoutId,
    p_success:    success,
  })

  await audit({
    action:     'wallet.unlocked',
    actorType:  'system',
    targetType: 'wallet',
    targetId:   creatorId,
    after:      { amount, payoutId, success },
  })
}
