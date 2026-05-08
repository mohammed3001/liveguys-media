/**
 * RevenueCat REST API v1 client — backend only.
 * Secret key MUST NOT be exposed to any client-side code.
 *
 * Docs: https://www.revenuecat.com/docs/api-v1
 */

const RC_BASE = 'https://api.revenuecat.com/v1'

function getSecretKey(): string {
  const key = process.env.REVENUECAT_SECRET_KEY
  if (!key) throw new Error('REVENUECAT_SECRET_KEY is not set')
  return key
}

function authHeaders(): Record<string, string> {
  return {
    Authorization:  `Bearer ${getSecretKey()}`,
    'Content-Type': 'application/json',
  }
}

// ── Types ──────────────────────────────────────────────────────────────────────

export type EntitlementStatus = 'active' | 'trial' | 'grace_period' | 'expired' | 'cancelled'

export interface RCEntitlement {
  id:              string
  status:          EntitlementStatus
  expiresAt:       string | null
  purchasedAt:     string | null
  productId:       string | null
  periodType:      'trial' | 'intro' | 'normal' | null
  store:           string | null
}

export interface RCSubscriber {
  appUserId:    string
  entitlements: Record<string, RCEntitlement>
  rawResponse:  unknown
}

// ── Subscriber fetch ───────────────────────────────────────────────────────────

export async function getSubscriber(appUserId: string): Promise<RCSubscriber> {
  const res = await fetch(`${RC_BASE}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: authHeaders(),
  })

  if (!res.ok) {
    const body = await res.text()
    throw Object.assign(new Error(`RevenueCat API error ${res.status}: ${body}`), { status: res.status })
  }

  const json = await res.json() as Record<string, unknown>
  const subscriber = json.subscriber as Record<string, unknown>
  const rawEntitlements = (subscriber.entitlements ?? {}) as Record<string, Record<string, unknown>>

  const entitlements: Record<string, RCEntitlement> = {}

  for (const [id, e] of Object.entries(rawEntitlements)) {
    entitlements[id] = {
      id,
      status:      resolveEntitlementStatus(e),
      expiresAt:   (e.expires_date as string) ?? null,
      purchasedAt: (e.purchase_date as string) ?? null,
      productId:   (e.product_identifier as string) ?? null,
      periodType:  (e.period_type as RCEntitlement['periodType']) ?? null,
      store:       (e.store as string) ?? null,
    }
  }

  return {
    appUserId,
    entitlements,
    rawResponse: json,
  }
}

function resolveEntitlementStatus(e: Record<string, unknown>): EntitlementStatus {
  const now = Date.now()
  const expiresMs = e.expires_date ? new Date(e.expires_date as string).getTime() : null
  const periodType = e.period_type as string | null

  if (!expiresMs || expiresMs > now) {
    if (periodType === 'trial') return 'trial'
    return 'active'
  }

  // Grace period: RC sets grace_period_expires_date when billing fails
  const graceMs = e.grace_period_expires_date
    ? new Date(e.grace_period_expires_date as string).getTime()
    : null

  if (graceMs && graceMs > now) return 'grace_period'

  // Unsubscribe detected: unsubscribe_detected_at is set
  if (e.unsubscribe_detected_at) return 'cancelled'

  return 'expired'
}

// ── Entitlement check helpers ──────────────────────────────────────────────────

/** Returns true if the user has any active/trial/grace_period entitlement with the given id. */
export function isEntitlementActive(subscriber: RCSubscriber, entitlementId: string): boolean {
  const e = subscriber.entitlements[entitlementId]
  if (!e) return false
  return e.status === 'active' || e.status === 'trial' || e.status === 'grace_period'
}

/** Returns the subscriber's entitlement status for the given id, or 'expired' if absent. */
export function getEntitlementStatus(subscriber: RCSubscriber, entitlementId: string): EntitlementStatus {
  return subscriber.entitlements[entitlementId]?.status ?? 'expired'
}

// ── Grant entitlement (RC Promotional) ────────────────────────────────────────

export async function grantEntitlement(
  appUserId:     string,
  entitlementId: string,
  durationDays:  number,
): Promise<void> {
  const res = await fetch(`${RC_BASE}/subscribers/${encodeURIComponent(appUserId)}/entitlements/${encodeURIComponent(entitlementId)}/promotional`, {
    method:  'POST',
    headers: authHeaders(),
    body:    JSON.stringify({ duration: `${durationDays}d` }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw Object.assign(new Error(`RC grant entitlement failed ${res.status}: ${body}`), { status: res.status })
  }
}

// ── Delete subscriber (GDPR) ──────────────────────────────────────────────────

export async function deleteSubscriber(appUserId: string): Promise<void> {
  const res = await fetch(`${RC_BASE}/subscribers/${encodeURIComponent(appUserId)}`, {
    method:  'DELETE',
    headers: authHeaders(),
  })

  if (!res.ok && res.status !== 404) {
    const body = await res.text()
    throw Object.assign(new Error(`RC delete subscriber failed ${res.status}: ${body}`), { status: res.status })
  }
}
