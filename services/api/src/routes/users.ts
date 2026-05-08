import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { authMiddleware } from '../middleware/auth'
import { audit } from '../lib/audit.service'

export const usersRouter = new Hono()

usersRouter.use('*', authMiddleware)

// ─── GET /api/users/me/export — GDPR data export ──────────────────────────────

usersRouter.get('/me/export', async (c) => {
  const userId = c.get('userId')

  const [
    { data: user },
    { data: profile },
    { data: posts },
    { data: transactions },
    { data: messages },
    { data: subscriptions },
  ] = await Promise.all([
    supabase.from('users')
      .select('id, email, phone, role, kyc_status, country_code, created_at, terms_accepted_at, terms_version')
      .eq('id', userId).single(),
    supabase.from('profiles')
      .select('display_name, username, bio, avatar_url, cover_url, follower_count, following_count, created_at')
      .eq('user_id', userId).single(),
    supabase.from('posts')
      .select('id, type, caption, visibility, moderation_status, created_at')
      .eq('creator_id', userId)
      .is('deleted_at', null)
      .limit(500),
    supabase.from('transactions')
      .select('id, type, amount, currency, status, created_at')
      .eq('user_id', userId)
      .limit(500),
    supabase.from('live_chat_messages')
      .select('id, message, sent_at, is_hidden')
      .eq('user_id', userId)
      .limit(1000),
    supabase.from('subscriptions')
      .select('id, creator_id, tier_id, status, started_at, expires_at')
      .eq('subscriber_id', userId)
      .limit(200),
  ])

  await audit({
    action:     'user.data_exported',
    actorType:  'user',
    actorId:    userId,
    targetType: 'user',
    targetId:   userId,
  })

  return c.json({
    data: {
      exportedAt: new Date().toISOString(),
      user,
      profile,
      posts:         posts         ?? [],
      transactions:  transactions  ?? [],
      messages:      messages      ?? [],
      subscriptions: subscriptions ?? [],
    },
  })
})

// ─── DELETE /api/users/me — GDPR right to erasure (soft delete + queue purge) ─

usersRouter.delete('/me', async (c) => {
  const userId = c.get('userId')

  const { data: user } = await supabase
    .from('users').select('role, deleted_at').eq('id', userId).single()

  if (!user) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)
  if (user.deleted_at) return c.json({ error: { code: 'ALREADY_DELETED', message: 'Account already scheduled for deletion' } }, 409)
  if (user.role === 'admin') return c.json({ error: { code: 'FORBIDDEN', message: 'Admin accounts cannot be self-deleted' } }, 403)

  const now = new Date().toISOString()

  await supabase.from('users').update({
    deleted_at:              now,
    data_purge_requested_at: now,
  }).eq('id', userId)

  // Remove active sessions and device tokens immediately
  await Promise.all([
    supabase.from('device_tokens').delete().eq('user_id', userId),
    supabase.auth.admin.deleteUser(userId),
  ])

  await audit({
    action:     'user.deletion_requested',
    actorType:  'user',
    actorId:    userId,
    targetType: 'user',
    targetId:   userId,
    after:      { deleted_at: now },
  })

  return c.json({ data: { success: true, message: 'Your account has been scheduled for deletion. Data will be purged within 30 days.' } })
})

// ─── POST /api/users/me/terms-accept ─────────────────────────────────────────

const termsAcceptSchema = z.object({
  version: z.string().min(1),
})

usersRouter.post('/me/terms-accept', zValidator('json', termsAcceptSchema), async (c) => {
  const userId = c.get('userId')
  const { version } = c.req.valid('json')

  const { error } = await supabase.from('users').update({
    terms_accepted_at: new Date().toISOString(),
    terms_version:     version,
  }).eq('id', userId)

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  return c.json({ data: { accepted: true, version } })
})
