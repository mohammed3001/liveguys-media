import * as firebaseAdmin from 'firebase-admin'
import { supabase }      from '../lib/supabase'
import { audit }         from '../lib/audit.service'

export type NotificationType =
  | 'new_subscriber'
  | 'new_gift'
  | 'new_tip'
  | 'new_comment'
  | 'new_message'
  | 'stream_live'
  | 'event_reminder'
  | 'payout_update'
  | 'promo'

export type NotificationStatus = 'pending' | 'sent' | 'failed' | 'skipped'

export interface DeviceToken {
  id:          string
  userId:      string
  token:       string
  platform:    'ios' | 'android' | 'web'
  isActive:    boolean
  lastSeenAt:  string
  createdAt:   string
}

export interface NotificationPreference {
  type:      NotificationType
  isEnabled: boolean
}

export interface QueueEntry {
  id:           string
  userId:       string
  type:         string
  title:        string
  body:         string
  data:         Record<string, unknown>
  status:       NotificationStatus
  scheduledAt:  string
  sentAt:       string | null
  errorMessage: string | null
  createdAt:    string
}

// ── Push transport abstraction ────────────────────────────────────────────────
// Default implementation uses Firebase Admin SDK (FCM HTTP v1).
// Replace in tests via setTransport(). Gracefully degrades when credentials absent.

export interface PushTransport {
  send(params: {
    tokens:   string[]
    title:    string
    body:     string
    data:     Record<string, unknown>
    platform: 'ios' | 'android' | 'web'
  }): Promise<{ succeeded: string[]; failed: string[] }>
}

// ── Firebase lazy initialization ──────────────────────────────────────────────
// Checked once per process. Returns false when FIREBASE_SERVICE_ACCOUNT_JSON is
// absent or contains placeholder credentials — no crash, just silently skips push.

let _fbChecked   = false
let _fbAvailable = false

function ensureFirebase(): boolean {
  if (_fbChecked) return _fbAvailable
  _fbChecked = true

  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!json) {
    console.warn('[push] FIREBASE_SERVICE_ACCOUNT_JSON not configured — push disabled')
    return false
  }

  try {
    if (firebaseAdmin.apps.length === 0) {
      firebaseAdmin.initializeApp({
        credential: firebaseAdmin.credential.cert(
          JSON.parse(json) as firebaseAdmin.ServiceAccount
        ),
      })
    }
    _fbAvailable = true
    return true
  } catch (err) {
    console.warn('[push] Firebase init failed (placeholder credentials?):', (err as Error).message)
    return false
  }
}

let activeTransport: PushTransport = {
  async send({ tokens, title, body, data }) {
    if (!ensureFirebase() || tokens.length === 0) {
      return { succeeded: [], failed: tokens }
    }

    try {
      const messaging = firebaseAdmin.messaging()
      const response  = await messaging.sendEach(
        tokens.map(token => ({
          token,
          notification: { title, body },
          // FCM data payload values must all be strings
          data: Object.fromEntries(
            Object.entries(data).map(([k, v]) => [k, String(v)])
          ),
        }))
      )

      const succeeded: string[] = []
      const failed:    string[] = []
      response.responses.forEach((r, i) => {
        if (r.success) succeeded.push(tokens[i]!)
        else           failed.push(tokens[i]!)
      })
      return { succeeded, failed }
    } catch (err) {
      console.error('[push] FCM sendEach error:', (err as Error).message)
      return { succeeded: [], failed: tokens }
    }
  },
}

export function setTransport(t: PushTransport): void {
  activeTransport = t
}

// ── Device tokens ─────────────────────────────────────────────────────────────

export async function registerToken(params: {
  userId:   string
  token:    string
  platform: 'ios' | 'android' | 'web'
}): Promise<DeviceToken> {
  const { userId, token, platform } = params

  const { data, error } = await supabase
    .from('device_tokens')
    .upsert(
      { user_id: userId, token, platform, is_active: true, last_seen_at: new Date().toISOString() },
      { onConflict: 'user_id,token' }
    )
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to register token'), { status: 500 })

  const r = data as Record<string, unknown>
  return {
    id:         r.id         as string,
    userId:     r.user_id    as string,
    token:      r.token      as string,
    platform:   r.platform   as DeviceToken['platform'],
    isActive:   r.is_active  as boolean,
    lastSeenAt: r.last_seen_at as string,
    createdAt:  r.created_at  as string,
  }
}

export async function deactivateToken(userId: string, tokenId: string): Promise<void> {
  const { error } = await supabase
    .from('device_tokens')
    .update({ is_active: false })
    .eq('id', tokenId)
    .eq('user_id', userId)

  if (error) throw Object.assign(new Error('Token not found'), { status: 404 })
}

// ── Preferences ───────────────────────────────────────────────────────────────

export async function getPreferences(userId: string): Promise<NotificationPreference[]> {
  const ALL_TYPES: NotificationType[] = [
    'new_subscriber', 'new_gift', 'new_tip', 'new_comment',
    'new_message', 'stream_live', 'event_reminder', 'payout_update', 'promo',
  ]

  const { data } = await supabase
    .from('notification_preferences')
    .select('type, is_enabled')
    .eq('user_id', userId)

  const saved = new Map((data ?? []).map(r => [(r as Record<string, unknown>).type as string, (r as Record<string, unknown>).is_enabled as boolean]))

  return ALL_TYPES.map(type => ({
    type,
    isEnabled: saved.has(type) ? saved.get(type)! : true,
  }))
}

export async function updatePreferences(userId: string, prefs: Partial<Record<NotificationType, boolean>>): Promise<void> {
  const rows = Object.entries(prefs).map(([type, is_enabled]) => ({
    user_id: userId, type, is_enabled,
  }))

  if (rows.length === 0) return

  const { error } = await supabase
    .from('notification_preferences')
    .upsert(rows, { onConflict: 'user_id,type' })

  if (error) throw Object.assign(new Error('Failed to update preferences'), { status: 500 })
}

// ── Enqueueing ────────────────────────────────────────────────────────────────

// Resolve template placeholders from data
function resolvePlaceholders(template: string, data: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(data[key] ?? `{${key}}`))
}

export async function enqueueForUser(params: {
  userId:      string
  type:        NotificationType
  data:        Record<string, unknown>
  scheduledAt?: string
}): Promise<string | null> {
  const { userId, type, data, scheduledAt } = params

  // Check preference (default: enabled if no row)
  const { data: pref } = await supabase
    .from('notification_preferences')
    .select('is_enabled')
    .eq('user_id', userId)
    .eq('type', type)
    .maybeSingle()

  if (pref && !(pref as Record<string, unknown>).is_enabled) return null

  // Resolve template
  const { data: tpl } = await supabase
    .from('notification_templates')
    .select('title_template, body_template')
    .eq('key', type)
    .single()

  const title = tpl ? resolvePlaceholders((tpl as Record<string, unknown>).title_template as string, data) : type
  const body  = tpl ? resolvePlaceholders((tpl as Record<string, unknown>).body_template  as string, data) : ''

  const { data: entry, error } = await supabase
    .from('notification_queue')
    .insert({
      user_id:      userId,
      type,
      title,
      body,
      data,
      status:       'pending',
      scheduled_at: scheduledAt ?? new Date().toISOString(),
    })
    .select('id')
    .single()

  if (error || !entry) return null
  return (entry as Record<string, unknown>).id as string
}

// Enqueue for all users in a segment
export async function enqueueForSegment(params: {
  segment:     'all' | 'creators' | 'viewers' | string
  type:        NotificationType
  data:        Record<string, unknown>
  adminId:     string
  scheduledAt?: string
}): Promise<{ enqueued: number }> {
  const { segment, type, data, adminId, scheduledAt } = params

  let userIds: string[] = []

  if (segment === 'all' || segment === 'creators' || segment === 'viewers') {
    // Paginate through all matching users to avoid the 10k row limit
    const PAGE = 1000
    let cursor: string | null = null
    do {
      let q = supabase.from('users').select('id').eq('is_active', true).order('id').limit(PAGE)
      if (segment === 'creators') q = q.eq('role', 'creator')
      if (segment === 'viewers')  q = q.eq('role', 'viewer')
      if (cursor) q = q.gt('id', cursor)

      const { data: page } = await q
      const rows = (page ?? []) as Record<string, unknown>[]
      userIds.push(...rows.map(r => r.id as string))
      cursor = rows.length === PAGE ? (rows[rows.length - 1]!.id as string) : null
    } while (cursor !== null)
  } else if (segment.startsWith('followers_of:')) {
    const creatorId = segment.replace('followers_of:', '')
    const { data: followers } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('followee_id', creatorId)
    userIds = (followers ?? []).map(r => (r as Record<string, unknown>).follower_id as string)

  } else if (segment.startsWith('subscribers_of:')) {
    const creatorId = segment.replace('subscribers_of:', '')
    const { data: subs } = await supabase
      .from('subscriptions')
      .select('subscriber_id')
      .eq('creator_id', creatorId)
      .in('status', ['active', 'cancelled'])
      .gt('next_renewal', new Date().toISOString())
    userIds = (subs ?? []).map(r => (r as Record<string, unknown>).subscriber_id as string)
  } else {
    throw Object.assign(new Error(`Unknown segment: ${segment}`), { status: 422 })
  }

  // Resolve template once
  const { data: tpl } = await supabase
    .from('notification_templates')
    .select('title_template, body_template')
    .eq('key', type)
    .single()

  const title = tpl ? resolvePlaceholders((tpl as Record<string, unknown>).title_template as string, data) : type
  const body  = tpl ? resolvePlaceholders((tpl as Record<string, unknown>).body_template  as string, data) : ''

  if (userIds.length === 0) return { enqueued: 0 }

  // Batch insert in chunks of 500
  const CHUNK = 500
  let enqueued = 0

  for (let i = 0; i < userIds.length; i += CHUNK) {
    const chunk = userIds.slice(i, i + CHUNK)
    const rows  = chunk.map(userId => ({
      user_id:      userId,
      type,
      title,
      body,
      data,
      status:       'pending',
      scheduled_at: scheduledAt ?? new Date().toISOString(),
    }))

    const { error } = await supabase.from('notification_queue').insert(rows)
    if (!error) enqueued += chunk.length
  }

  await audit({
    action:     'notification.broadcast',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'segment',
    targetId:   segment,
    after:      { type, enqueued, title },
  })

  return { enqueued }
}

// ── Worker: process pending queue ─────────────────────────────────────────────

export async function processQueue(limit = 100): Promise<{ sent: number; failed: number; skipped: number }> {
  const now = new Date().toISOString()

  const { data: pending, error } = await supabase
    .from('notification_queue')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_at', now)
    .order('scheduled_at', { ascending: true })
    .limit(limit)

  if (error || !pending) return { sent: 0, failed: 0, skipped: 0 }

  const entries = pending as Record<string, unknown>[]
  if (entries.length === 0) return { sent: 0, failed: 0, skipped: 0 }

  // ── Batch-fetch ALL tokens for ALL users in a single query ────────────────
  const allUserIds = [...new Set(entries.map(e => e.user_id as string))]

  const { data: allTokenRows } = await supabase
    .from('device_tokens')
    .select('user_id, token, platform')
    .in('user_id', allUserIds)
    .eq('is_active', true)

  // Build a map: userId → { platform → token[] }
  const tokensByUser = new Map<string, Map<string, string[]>>()
  for (const row of (allTokenRows ?? []) as Record<string, unknown>[]) {
    const uid      = row.user_id as string
    const platform = row.platform as string
    const token    = row.token   as string

    if (!tokensByUser.has(uid)) tokensByUser.set(uid, new Map())
    const byPlatform = tokensByUser.get(uid)!
    if (!byPlatform.has(platform)) byPlatform.set(platform, [])
    byPlatform.get(platform)!.push(token)
  }

  let sent = 0, failed = 0, skipped = 0
  const sentAt = new Date().toISOString()

  // ── Process entries in parallel per-user (still sequential per entry for
  //    status updates, but token lookups are O(1) now) ──────────────────────
  await Promise.all(entries.map(async (entry) => {
    const userId  = entry.user_id as string
    const entryId = entry.id      as string

    const byPlatform = tokensByUser.get(userId)
    if (!byPlatform || byPlatform.size === 0) {
      await supabase
        .from('notification_queue')
        .update({ status: 'skipped', sent_at: sentAt })
        .eq('id', entryId)
      skipped++
      return
    }

    const failedTokens: string[] = []

    await Promise.all(
      Array.from(byPlatform.entries()).map(async ([platform, tokens]) => {
        const result = await activeTransport.send({
          tokens,
          title:    entry.title as string,
          body:     entry.body  as string,
          data:     (entry.data as Record<string, unknown>) ?? {},
          platform: platform as 'ios' | 'android' | 'web',
        })
        failedTokens.push(...result.failed)
      })
    )

    // Deactivate permanently-failed tokens in bulk
    if (failedTokens.length > 0) {
      await supabase
        .from('device_tokens')
        .update({ is_active: false })
        .in('token', failedTokens)
        .eq('user_id', userId)

      // Remove from our in-memory map so retries don't attempt dead tokens
      for (const [platform, tokens] of byPlatform.entries()) {
        byPlatform.set(platform, tokens.filter(t => !failedTokens.includes(t)))
      }
    }

    const newStatus = failedTokens.length > 0 ? 'failed' : 'sent'
    await supabase
      .from('notification_queue')
      .update({ status: newStatus, sent_at: sentAt })
      .eq('id', entryId)

    if (newStatus === 'sent') sent++
    else                       failed++
  }))

  return { sent, failed, skipped }
}

// ── History ───────────────────────────────────────────────────────────────────

export async function listNotifications(userId: string, limit = 50): Promise<QueueEntry[]> {
  const { data, error } = await supabase
    .from('notification_queue')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(Math.min(limit, 100))

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  return (data ?? []).map(r => {
    const row = r as Record<string, unknown>
    return {
      id:           row.id           as string,
      userId:       row.user_id      as string,
      type:         row.type         as string,
      title:        row.title        as string,
      body:         row.body         as string,
      data:         (row.data        as Record<string, unknown>) ?? {},
      status:       row.status       as NotificationStatus,
      scheduledAt:  row.scheduled_at as string,
      sentAt:       (row.sent_at     as string) ?? null,
      errorMessage: (row.error_message as string) ?? null,
      createdAt:    row.created_at   as string,
    }
  })
}
