import { supabase } from './supabase'

export type Operation =
  | 'send_gift'
  | 'top_up'
  | 'subscribe'
  | 'ppv_purchase'
  | 'tip'
  | 'start_stream'
  | 'monetize_stream'
  | 'adult_content'
  | 'request_payout'
  | 'upload_media'
  | 'publish_content'
  | 'follow_user'
  | 'send_chat'
  | 'create_event'
  | 'register_event'

interface Rule {
  requireKyc?: 'approved'
  requireRole?: ('viewer' | 'creator' | 'admin')[]
  requireFlag?: string
  requireNotFrozen: boolean
}

// Declarative rule table — add new operations here only
const RULES: Record<Operation, Rule> = {
  send_gift:       { requireNotFrozen: true },
  top_up:          { requireNotFrozen: true },
  subscribe:       { requireNotFrozen: true },
  ppv_purchase:    { requireNotFrozen: true },
  tip:             { requireNotFrozen: true },
  start_stream:    { requireRole: ['creator', 'admin'], requireNotFrozen: true },
  monetize_stream: { requireRole: ['creator', 'admin'], requireKyc: 'approved', requireNotFrozen: true },
  adult_content:   { requireRole: ['creator', 'admin'], requireKyc: 'approved', requireFlag: 'adult_content', requireNotFrozen: true },
  request_payout:  { requireRole: ['creator', 'admin'], requireKyc: 'approved', requireNotFrozen: true },
  upload_media:    { requireRole: ['creator', 'admin'], requireNotFrozen: true },
  publish_content: { requireRole: ['creator', 'admin'], requireNotFrozen: true },
  follow_user:     { requireNotFrozen: true },
  send_chat:       { requireNotFrozen: true },
  create_event:    { requireRole: ['creator', 'admin'], requireKyc: 'approved', requireNotFrozen: true },
  register_event:  { requireNotFrozen: true },
}

export interface EligibilityResult {
  allowed: boolean
  code?: string
  reason?: string
}

export async function checkEligibility(
  userId: string,
  operation: Operation
): Promise<EligibilityResult> {
  const rule = RULES[operation]

  const { data: user } = await supabase
    .from('users')
    .select('role, kyc_status, is_active, is_frozen, frozen_reason, country_code')
    .eq('id', userId)
    .single()

  if (!user) {
    return { allowed: false, code: 'USER_NOT_FOUND', reason: 'User not found' }
  }

  if (!user.is_active) {
    return { allowed: false, code: 'ACCOUNT_INACTIVE', reason: 'Account is deactivated' }
  }

  if (rule.requireNotFrozen && user.is_frozen) {
    return {
      allowed: false,
      code: 'ACCOUNT_FROZEN',
      reason: user.frozen_reason ?? 'Account is temporarily frozen',
    }
  }

  if (rule.requireRole && !rule.requireRole.includes(user.role)) {
    return {
      allowed: false,
      code: 'INSUFFICIENT_ROLE',
      reason: `Requires role: ${rule.requireRole.join(' or ')}`,
    }
  }

  if (rule.requireKyc && user.kyc_status !== rule.requireKyc) {
    return {
      allowed: false,
      code: 'KYC_REQUIRED',
      reason: `Identity verification required (current status: ${user.kyc_status ?? 'none'})`,
    }
  }

  if (rule.requireFlag) {
    const { data: flag } = await supabase
      .from('feature_flags')
      .select('is_enabled, allowed_regions')
      .eq('key', rule.requireFlag)
      .single()

    if (!flag?.is_enabled) {
      return { allowed: false, code: 'FEATURE_DISABLED', reason: `Feature '${rule.requireFlag}' is not enabled` }
    }

    if (flag.allowed_regions?.length && user.country_code) {
      if (!(flag.allowed_regions as string[]).includes(user.country_code)) {
        return { allowed: false, code: 'REGION_RESTRICTED', reason: 'Feature not available in your region' }
      }
    }
  }

  return { allowed: true }
}

// Shorthand for routes: throws an HTTPException-compatible error on deny
export async function assertEligible(userId: string, operation: Operation): Promise<void> {
  const result = await checkEligibility(userId, operation)
  if (!result.allowed) {
    const err = new Error(result.reason ?? 'Operation not permitted') as Error & {
      code: string
      status: number
    }
    err.code = result.code ?? 'INELIGIBLE'
    err.status = 403
    throw err
  }
}
