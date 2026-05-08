/**
 * POST /webhooks/revenuecat
 *
 * Receives RevenueCat subscription lifecycle events and syncs state to Supabase.
 * Docs: https://www.revenuecat.com/docs/integrations/webhooks
 *
 * Verification: RC sends a shared secret in the Authorization header.
 * Set REVENUECAT_WEBHOOK_SECRET in env and configure the same value in the
 * RevenueCat dashboard → Project Settings → Integrations → Webhooks.
 */

import { Hono }    from 'hono'
import { supabase } from '../lib/supabase'
import { log as logger } from '../lib/logger'

export const revenueCatWebhookRouter = new Hono()

// ── Webhook event types ────────────────────────────────────────────────────────

type RCEventType =
  | 'INITIAL_PURCHASE'
  | 'RENEWAL'
  | 'PRODUCT_CHANGE'
  | 'CANCELLATION'
  | 'UNCANCELLATION'
  | 'BILLING_ISSUE'
  | 'EXPIRATION'
  | 'SUBSCRIBER_ALIAS'
  | 'SUBSCRIBER_TRANSFERRED'
  | 'TEST'

interface RCWebhookEvent {
  type:                      RCEventType
  id:                        string
  app_user_id:               string
  original_app_user_id:      string
  aliases:                   string[]
  product_id:                string | null
  entitlement_id:            string | null
  entitlement_ids:           string[]
  purchased_at_ms:           number
  expiration_at_ms:          number | null
  store:                     string
  environment:               'SANDBOX' | 'PRODUCTION'
  period_type:               'TRIAL' | 'INTRO' | 'NORMAL' | 'PROMOTIONAL'
  presented_offering_id:     string | null
  currency:                  string | null
  price:                     number | null
  price_in_purchased_currency: number | null
  event_timestamp_ms:        number
}

interface RCWebhookPayload {
  api_version: string
  event:       RCWebhookEvent
}

// ── Entitlement status derivation ─────────────────────────────────────────────

type RCSubscriptionStatus = 'active' | 'trial' | 'cancelled' | 'expired' | 'billing_issue'

function deriveStatus(event: RCWebhookEvent): RCSubscriptionStatus {
  switch (event.type) {
    case 'INITIAL_PURCHASE':
      return event.period_type === 'TRIAL' ? 'trial' : 'active'
    case 'RENEWAL':
    case 'UNCANCELLATION':
    case 'PRODUCT_CHANGE':
      return 'active'
    case 'CANCELLATION':
      return 'cancelled'
    case 'BILLING_ISSUE':
      return 'billing_issue'
    case 'EXPIRATION':
      return 'expired'
    default:
      return 'active'
  }
}

// ── Main handler ───────────────────────────────────────────────────────────────

revenueCatWebhookRouter.post('/', async (c) => {
  // Verify shared secret
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET
  if (secret) {
    const authHeader = c.req.header('Authorization')
    if (authHeader !== secret) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
  }

  let payload: RCWebhookPayload
  try {
    payload = await c.req.json() as RCWebhookPayload
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400)
  }

  const event = payload.event
  if (!event) return c.json({ received: true }) // unknown shape — ack and discard

  // Skip sandbox events in production to keep data clean
  if (event.environment === 'SANDBOX' && process.env.NODE_ENV === 'production') {
    return c.json({ received: true, skipped: 'sandbox' })
  }

  logger.info({ type: event.type, appUserId: event.app_user_id }, '[RC webhook] received')

  try {
    await handleEvent(event)
  } catch (err) {
    logger.error(err, '[RC webhook] handler error')
    // Return 200 so RC does not retry — we log and investigate separately.
    return c.json({ received: true, error: 'handler_error' })
  }

  return c.json({ received: true })
})

// ── Event dispatcher ───────────────────────────────────────────────────────────

async function handleEvent(event: RCWebhookEvent): Promise<void> {
  switch (event.type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'UNCANCELLATION':
    case 'PRODUCT_CHANGE':
    case 'CANCELLATION':
    case 'BILLING_ISSUE':
    case 'EXPIRATION':
      await upsertRCSubscription(event)
      break

    case 'SUBSCRIBER_ALIAS':
      // RC sends this when two app_user_ids are aliased together.
      // We don't need to act — RC resolves entitlements across aliases.
      break

    case 'TEST':
      logger.info('[RC webhook] test event received — no action taken')
      break
  }
}

// ── Upsert revenuecat_subscriptions table ─────────────────────────────────────

async function upsertRCSubscription(event: RCWebhookEvent): Promise<void> {
  const status    = deriveStatus(event)
  const expiresAt = event.expiration_at_ms
    ? new Date(event.expiration_at_ms).toISOString()
    : null

  // app_user_id is set to the Supabase user UUID when the SDK is initialised.
  const userId = event.app_user_id

  const { error } = await supabase
    .from('revenuecat_subscriptions')
    .upsert(
      {
        user_id:          userId,
        rc_event_id:      event.id,
        rc_product_id:    event.product_id,
        entitlement_ids:  event.entitlement_ids,
        status,
        period_type:      event.period_type.toLowerCase(),
        store:            event.store,
        environment:      event.environment.toLowerCase(),
        purchased_at:     new Date(event.purchased_at_ms).toISOString(),
        expires_at:       expiresAt,
        price_usd:        event.price,
        currency:         event.currency,
        updated_at:       new Date().toISOString(),
      },
      {
        // One row per user + product combination; update on new events.
        onConflict:        'user_id,rc_product_id',
        ignoreDuplicates:  false,
      }
    )

  if (error) {
    throw Object.assign(new Error(`RC subscription upsert failed: ${error.message}`), { cause: error })
  }

  // Invalidate any entitlement cache for this user so the middleware re-fetches.
  await supabase
    .from('users')
    .update({ rc_subscription_status: status, rc_expires_at: expiresAt })
    .eq('id', userId)
}
