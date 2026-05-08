import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { authMiddleware } from '../middleware/auth'
import { audit } from '../lib/audit.service'
import { upsertCreator } from '../lib/search'

export const profilesRouter = new Hono()

profilesRouter.use('*', authMiddleware)

// ─── Schemas ──────────────────────────────────────────────────────────────────

const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  username:    z.string().min(3).max(30).regex(/^[a-z0-9_]+$/, 'lowercase letters, numbers, underscores only').optional(),
  bio:         z.string().max(300).optional(),
  avatarUrl:   z.string().url().optional(),
  coverUrl:    z.string().url().optional(),
})

const creatorSettingsSchema = z.object({
  subscriptionPriceUsd:  z.number().min(1).max(999).optional(),
  privateRoomThreshold:  z.number().int().min(10).max(10000).optional(),
  adultContentEnabled:   z.boolean().optional(),
})

const becomeCreatorSchema = z.object({
  displayName: z.string().min(2).max(60),
  username:    z.string().min(3).max(30).regex(/^[a-z0-9_]+$/),
  bio:         z.string().min(10).max(300),
})

const setupSchema = z.object({
  displayName: z.string().min(2).max(60),
  username:    z.string().min(3).max(30).regex(/^[a-z0-9_]+$/),
  role:        z.enum(['viewer', 'creator']),
})

// ─── POST /api/profiles/setup — initial onboarding ───────────────────────────

profilesRouter.post('/setup', zValidator('json', setupSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  const { data: taken } = await supabase
    .from('profiles').select('user_id').eq('username', body.username)
    .neq('user_id', userId).single()

  if (taken) {
    return c.json({ error: { code: 'USERNAME_TAKEN', message: 'Username already taken' } }, 409)
  }

  await Promise.all([
    supabase.from('users').update({ role: body.role }).eq('id', userId),
    supabase.from('profiles').upsert({
      user_id:      userId,
      display_name: body.displayName,
      username:     body.username,
      is_creator:   body.role === 'creator',
      updated_at:   new Date().toISOString(),
    }, { onConflict: 'user_id' }),
  ])

  return c.json({ data: { success: true, role: body.role } }, 201)
})

// ─── GET /api/profiles/me ─────────────────────────────────────────────────────

profilesRouter.get('/me', async (c) => {
  const userId = c.get('userId')

  const [{ data: user }, { data: profile }, { data: eligibility }, { data: wallet }] =
    await Promise.all([
      supabase.from('users')
        .select('role, kyc_status, operational_state, country_code, created_at')
        .eq('id', userId).single(),
      supabase.from('profiles')
        .select('*')
        .eq('user_id', userId).single(),
      supabase.from('creator_eligibility')
        .select('can_monetize, can_stream, can_adult_content, can_payout')
        .eq('user_id', userId).single(),
      supabase.from('wallets')
        .select('balance_credits, balance_payable_usd')
        .eq('user_id', userId).single(),
    ])

  return c.json({
    data: {
      user,
      profile,
      eligibility: eligibility ?? { can_monetize: false, can_stream: true, can_adult_content: false, can_payout: false },
      wallet:      wallet      ?? { balance_credits: 0, balance_payable_usd: 0 },
    },
  })
})

// ─── PATCH /api/profiles/me ───────────────────────────────────────────────────

profilesRouter.patch('/me', zValidator('json', updateProfileSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  // Username uniqueness check
  if (body.username) {
    const { data: taken } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('username', body.username)
      .neq('user_id', userId)
      .single()

    if (taken) {
      return c.json({ error: { code: 'USERNAME_TAKEN', message: 'Username already taken' } }, 409)
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (body.displayName !== undefined) patch.display_name = body.displayName
  if (body.username    !== undefined) patch.username     = body.username
  if (body.bio         !== undefined) patch.bio          = body.bio
  if (body.avatarUrl   !== undefined) patch.avatar_url   = body.avatarUrl
  if (body.coverUrl    !== undefined) patch.cover_url    = body.coverUrl

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit({ action: 'eligibility.recalculated', actorType: 'user', actorId: userId, targetType: 'profile', targetId: userId, after: patch })

  // Sync creator index if this is a creator profile — fire-and-forget
  if (data && (data as Record<string, unknown>).is_creator) {
    const d = data as Record<string, unknown>
    upsertCreator({
      id:             userId,
      username:       (d.username     as string) ?? '',
      display_name:   (d.display_name as string) ?? '',
      bio:            (d.bio          as string | null) ?? null,
      avatar_url:     (d.avatar_url   as string | null) ?? null,
      follower_count: (d.follower_count as number) ?? 0,
      is_verified:    (d.is_verified  as boolean) ?? false,
      is_live:        false,
    })
  }

  return c.json({ data })
})

// ─── POST /api/profiles/become-creator ───────────────────────────────────────

profilesRouter.post('/become-creator', zValidator('json', becomeCreatorSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  // Check current role
  const { data: user } = await supabase
    .from('users').select('role').eq('id', userId).single()

  if (user?.role === 'creator' || user?.role === 'admin') {
    return c.json({ data: { alreadyCreator: true } })
  }

  // Username uniqueness
  const { data: taken } = await supabase
    .from('profiles').select('user_id').eq('username', body.username).single()

  if (taken) {
    return c.json({ error: { code: 'USERNAME_TAKEN', message: 'Username already taken' } }, 409)
  }

  // Upgrade role and upsert profile in parallel
  await Promise.all([
    supabase.from('users').update({ role: 'creator' }).eq('id', userId),
    supabase.from('profiles').upsert({
      user_id:      userId,
      display_name: body.displayName,
      username:     body.username,
      bio:          body.bio,
      is_creator:   true,
      updated_at:   new Date().toISOString(),
    }, { onConflict: 'user_id' }),
    supabase.from('creator_settings').upsert({
      user_id:    userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id', ignoreDuplicates: true }),
  ])

  await audit({
    action:    'eligibility.recalculated',
    actorType: 'user',
    actorId:   userId,
    targetType: 'user',
    targetId:  userId,
    after:     { role: 'creator', username: body.username },
  })

  return c.json({ data: { success: true, role: 'creator' } }, 201)
})

// ─── PATCH /api/profiles/creator-settings ────────────────────────────────────

profilesRouter.patch('/creator-settings', zValidator('json', creatorSettingsSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')
  const role   = c.get('userRole')

  if (role !== 'creator' && role !== 'admin') {
    return c.json({ error: { code: 'INSUFFICIENT_ROLE', message: 'Creator account required' } }, 403)
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (body.subscriptionPriceUsd !== undefined) patch.subscription_price_usd  = body.subscriptionPriceUsd
  if (body.privateRoomThreshold !== undefined) patch.private_room_threshold  = body.privateRoomThreshold
  if (body.adultContentEnabled  !== undefined) patch.adult_content_enabled   = body.adultContentEnabled

  const { data, error } = await supabase
    .from('creator_settings')
    .update(patch)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  // adult_content_enabled change triggers eligibility recalc via DB trigger
  return c.json({ data })
})

// ─── GET /api/profiles/:username — public profile ────────────────────────────

profilesRouter.get('/:username', async (c) => {
  const { username } = c.req.param()

  const { data: profile } = await supabase
    .from('profiles')
    .select('user_id, display_name, username, bio, avatar_url, cover_url, is_creator, is_verified, tier, follower_count, following_count, post_count')
    .eq('username', username)
    .single()

  if (!profile) return c.json({ error: { code: 'NOT_FOUND', message: 'Profile not found' } }, 404)

  // Parallel: fetch posts + live session (derived state, no column on profiles)
  const [{ data: posts }, { data: liveSession }] = await Promise.all([
    supabase
      .from('posts')
      .select('id, type, thumbnail_url, caption, view_count, like_count, created_at')
      .eq('creator_id', profile.user_id)
      .eq('visibility', 'public')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(12),
    supabase
      .from('live_sessions')
      .select('id')
      .eq('creator_id', profile.user_id)
      .eq('status', 'live')
      .maybeSingle(),
  ])

  return c.json({ data: { profile: { ...profile, is_live: !!liveSession }, posts: posts ?? [] } })
})
