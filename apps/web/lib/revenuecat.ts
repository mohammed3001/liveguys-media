/**
 * RevenueCat Web SDK (purchases-js) service.
 *
 * Uses the PUBLIC API key — never the secret key.
 * The App User ID is set to the Supabase user UUID so entitlements are
 * shared across mobile and web for the same account.
 *
 * Docs: https://www.revenuecat.com/docs/web/web-billing/web-sdk
 * Project ID: proj1f4299ed
 */

import {
  Purchases,
  type CustomerInfo,
  type Offerings,
  type Package,
  type PurchaseResult,
  ErrorCode,
  PurchasesError,
} from '@revenuecat/purchases-js'

// ── Entitlement IDs — must match the RC dashboard and mobile app ──────────────

export const ENTITLEMENT_PREMIUM = 'premium'
export const ENTITLEMENT_CREATOR = 'creator'

// ── Types ─────────────────────────────────────────────────────────────────────

export type EntitlementStatus = 'active' | 'trial' | 'grace_period' | 'expired' | 'cancelled'

// ── Singleton ─────────────────────────────────────────────────────────────────

let _instance: Purchases | null = null

function getApiKey(): string {
  const key = process.env.NEXT_PUBLIC_REVENUECAT_API_KEY_WEB
  if (!key) throw new Error('NEXT_PUBLIC_REVENUECAT_API_KEY_WEB is not set')
  return key
}

/**
 * Initialise (or re-initialise) the RC SDK with the given user ID.
 * Call this once the Supabase session is available on the client.
 */
export async function configureRevenueCat(supabaseUserId: string): Promise<Purchases> {
  if (_instance) {
    // SDK is already configured — check if the user changed (e.g. after login)
    const info = await _instance.getCustomerInfo()
    if ((info as unknown as { originalAppUserId?: string }).originalAppUserId !== supabaseUserId) {
      _instance = Purchases.configure(getApiKey(), supabaseUserId)
    }
    return _instance
  }

  _instance = Purchases.configure(getApiKey(), supabaseUserId)
  return _instance
}

/** Returns the configured instance, or null if not yet initialised. */
export function getRevenueCat(): Purchases | null {
  return _instance
}

// ── CustomerInfo ──────────────────────────────────────────────────────────────

export async function getCustomerInfo(): Promise<CustomerInfo | null> {
  try {
    return await _instance?.getCustomerInfo() ?? null
  } catch {
    return null
  }
}

// ── Entitlement helpers ───────────────────────────────────────────────────────

export function isEntitlementActive(info: CustomerInfo, entitlementId: string): boolean {
  return entitlementId in info.entitlements.active
}

export function getEntitlementStatus(info: CustomerInfo, entitlementId: string): EntitlementStatus {
  const active = info.entitlements.active[entitlementId]
  if (active) {
    return active.periodType === 'trial' ? 'trial' : 'active'
  }

  const all = info.entitlements.all[entitlementId]
  if (!all) return 'expired'

  if (all.unsubscribeDetectedAt) return 'cancelled'
  if (all.expirationDate && new Date(all.expirationDate) < new Date()) return 'expired'

  return 'expired'
}

export async function hasPremiumAccess(): Promise<boolean> {
  const info = await getCustomerInfo()
  if (!info) return false
  return isEntitlementActive(info, ENTITLEMENT_PREMIUM)
}

// ── Offerings ─────────────────────────────────────────────────────────────────

export async function getOfferings(): Promise<Offerings | null> {
  try {
    return await _instance?.getOfferings() ?? null
  } catch {
    return null
  }
}

// ── Purchase ──────────────────────────────────────────────────────────────────

export interface PurchaseOutcome {
  success:      boolean
  customerInfo: CustomerInfo | null
  cancelled:    boolean
  error:        string | null
}

export async function purchasePackage(pkg: Package, email: string): Promise<PurchaseOutcome> {
  if (!_instance) {
    return { success: false, customerInfo: null, cancelled: false, error: 'RC not initialised' }
  }

  try {
    const result: PurchaseResult = await _instance.purchase({
      rcPackage:         pkg,
      customerEmail:     email,
    })

    return {
      success:      true,
      customerInfo: result.customerInfo,
      cancelled:    false,
      error:        null,
    }
  } catch (err) {
    if (err instanceof PurchasesError && err.errorCode === ErrorCode.UserCancelledError) {
      return { success: false, customerInfo: null, cancelled: true, error: null }
    }
    const message = err instanceof Error ? err.message : 'Purchase failed'
    return { success: false, customerInfo: null, cancelled: false, error: message }
  }
}
