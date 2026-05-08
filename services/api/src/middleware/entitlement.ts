/**
 * Entitlement middleware — verifies a user holds an active RevenueCat entitlement.
 *
 * Usage:
 *   import { requireEntitlement } from '../middleware/entitlement'
 *   router.get('/premium-content', authMiddleware, requireEntitlement('premium'), handler)
 *
 * Strategy:
 *   1. Check the fast-path: `revenuecat_subscriptions` row cached in Supabase.
 *   2. On cache miss or expired row, call RC REST API, update cache, re-evaluate.
 *
 * This avoids a live RC API call on every request while keeping entitlement
 * state fresh after each webhook upsert.
 */

import { createMiddleware } from 'hono/factory'
import { getSubscriber, isEntitlementActive } from '../revenuecat/revenuecat.service'
import { supabase }                           from '../lib/supabase'
import { redis }                              from '../lib/redis'

const ENTITLEMENT_CACHE_TTL = 120 // seconds — short enough to react to cancellations quickly

function cacheKey(userId: string, entitlementId: string): string {
  return `rc_ent:${userId}:${entitlementId}`
}

async function getFromCache(userId: string, entitlementId: string): Promise<boolean | null> {
  try {
    const raw = await redis.get(cacheKey(userId, entitlementId))
    if (raw === null) return null
    return raw === '1'
  } catch {
    return null
  }
}

async function setInCache(userId: string, entitlementId: string, active: boolean): Promise<void> {
  try {
    await redis.set(cacheKey(userId, entitlementId), active ? '1' : '0', 'EX', ENTITLEMENT_CACHE_TTL)
  } catch {
    // Non-fatal — request proceeds without cache
  }
}

/** Invalidate entitlement cache for a user — call after webhook upserts. */
export async function invalidateEntitlementCache(userId: string, entitlementId?: string): Promise<void> {
  try {
    if (entitlementId) {
      await redis.del(cacheKey(userId, entitlementId))
    } else {
      // Pattern delete all entitlements for this user
      const keys = await redis.keys(`rc_ent:${userId}:*`)
      if (keys.length > 0) await redis.del(...keys)
    }
  } catch {
    // Non-fatal
  }
}

async function checkEntitlementLive(userId: string, entitlementId: string): Promise<boolean> {
  // Fast path: check the locally cached Supabase row first.
  const { data: row } = await supabase
    .from('revenuecat_subscriptions')
    .select('status, expires_at, entitlement_ids')
    .eq('user_id', userId)
    .contains('entitlement_ids', [entitlementId])
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (row) {
    const r = row as Record<string, unknown>
    const status    = r.status as string
    const expiresAt = r.expires_at as string | null

    const activeStatuses = new Set(['active', 'trial', 'billing_issue'])
    if (activeStatuses.has(status)) {
      if (!expiresAt || new Date(expiresAt) > new Date()) {
        return true
      }
    }
  }

  // Slow path: fetch live from RC and update the cache.
  try {
    const subscriber = await getSubscriber(userId)
    const active     = isEntitlementActive(subscriber, entitlementId)
    await setInCache(userId, entitlementId, active)
    return active
  } catch {
    // If RC is unreachable, fall back to the Supabase row result (deny if no row).
    return false
  }
}

/**
 * Factory: returns a Hono middleware that blocks the request with 403 unless
 * the authenticated user holds an active `entitlementId` entitlement.
 *
 * Must be used after `authMiddleware` (requires `userId` in context).
 */
export function requireEntitlement(entitlementId: string) {
  return createMiddleware(async (c, next) => {
    const userId = c.get('userId')
    if (!userId) {
      return c.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, 401)
    }

    // L1: Redis cache
    const cached = await getFromCache(userId, entitlementId)
    if (cached === true) {
      return next()
    }
    if (cached === false) {
      return c.json({
        error: {
          code:    'ENTITLEMENT_REQUIRED',
          message: `An active "${entitlementId}" subscription is required`,
        },
      }, 403)
    }

    // L2: DB + RC live check
    const active = await checkEntitlementLive(userId, entitlementId)
    await setInCache(userId, entitlementId, active)

    if (!active) {
      return c.json({
        error: {
          code:    'ENTITLEMENT_REQUIRED',
          message: `An active "${entitlementId}" subscription is required`,
        },
      }, 403)
    }

    return next()
  })
}

/**
 * Returns the entitlement status of a user without blocking the request.
 * Useful for content that is partially gated (show paywall overlay vs hard block).
 */
export async function getUserEntitlementStatus(
  userId:        string,
  entitlementId: string,
): Promise<'active' | 'trial' | 'grace_period' | 'expired' | 'cancelled'> {
  const cached = await getFromCache(userId, entitlementId)
  if (cached !== null) return cached ? 'active' : 'expired'

  try {
    const { getSubscriber: fetchSub, getEntitlementStatus } = await import('../revenuecat/revenuecat.service')
    const subscriber = await fetchSub(userId)
    return getEntitlementStatus(subscriber, entitlementId)
  } catch {
    return 'expired'
  }
}
