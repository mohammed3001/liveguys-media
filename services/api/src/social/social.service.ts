import { supabase }                from '../lib/supabase'
import { audit }                   from '../lib/audit.service'
import { invalidateFollowingFeed } from '../lib/cache'

export interface ProfileSummary {
  userId:      string
  displayName: string
  username:    string
  avatarUrl:   string | null
  isVerified:  boolean
  followedAt:  string
}

export interface FollowListResult {
  items:      ProfileSummary[]
  nextCursor: string | null
  hasMore:    boolean
}

// ── followUser ────────────────────────────────────────────────────────────────

export async function followUser(
  followerId: string,
  followeeId: string,
): Promise<{ status: string }> {
  const { data, error } = await supabase.rpc('follow_user', {
    p_follower: followerId,
    p_followee: followeeId,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const status = data as string

  if (status === 'SELF_FOLLOW') {
    throw Object.assign(new Error('You cannot follow yourself'), { status: 422, code: 'SELF_FOLLOW' })
  }
  if (status === 'BLOCKED') {
    throw Object.assign(new Error('Follow not permitted'), { status: 403, code: 'BLOCKED' })
  }
  if (status === 'USER_NOT_FOUND') {
    throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' })
  }
  if (status === 'USER_INACTIVE') {
    throw Object.assign(new Error('User account is inactive'), { status: 422, code: 'USER_INACTIVE' })
  }

  if (status === 'FOLLOWED') {
    await Promise.all([
      audit({
        action:     'social.followed',
        actorType:  'user',
        actorId:    followerId,
        targetType: 'user',
        targetId:   followeeId,
      }),
      invalidateFollowingFeed(followerId),
    ])
  }

  return { status }
}

// ── unfollowUser ──────────────────────────────────────────────────────────────

export async function unfollowUser(
  followerId: string,
  followeeId: string,
): Promise<{ status: string }> {
  const { data, error } = await supabase.rpc('unfollow_user', {
    p_follower: followerId,
    p_followee: followeeId,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const status = data as string

  if (status === 'UNFOLLOWED') {
    await Promise.all([
      audit({
        action:     'social.unfollowed',
        actorType:  'user',
        actorId:    followerId,
        targetType: 'user',
        targetId:   followeeId,
      }),
      invalidateFollowingFeed(followerId),
    ])
  }

  return { status }
}

// ── getFollowers ──────────────────────────────────────────────────────────────
// Returns people who follow `userId`, newest first.

export async function getFollowers(params: {
  userId:  string
  cursor?: string
  limit?:  number
}): Promise<FollowListResult> {
  const { userId, cursor, limit = 20 } = params

  let q = supabase
    .from('follows')
    .select('follower_id, created_at')
    .eq('followee_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (cursor) q = q.lt('created_at', cursor)

  const { data: rows, error } = await q
  if (error) throw new Error(error.message)

  if (!rows || rows.length === 0) return { items: [], nextCursor: null, hasMore: false }

  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)
  const ids     = page.map(r => r.follower_id as string)

  const { data: profiles } = await supabase
    .from('profiles')
    .select('user_id, display_name, username, avatar_url, is_verified')
    .in('user_id', ids)

  const profileMap = Object.fromEntries((profiles ?? []).map(p => [p.user_id, p]))

  const items: ProfileSummary[] = page.map(r => {
    const p = profileMap[r.follower_id as string]
    return {
      userId:      r.follower_id as string,
      displayName: p?.display_name ?? '',
      username:    p?.username     ?? '',
      avatarUrl:   p?.avatar_url   ?? null,
      isVerified:  p?.is_verified  ?? false,
      followedAt:  r.created_at   as string,
    }
  })

  const nextCursor = hasMore ? (page[page.length - 1].created_at as string) : null
  return { items, nextCursor, hasMore }
}

// ── getFollowing ──────────────────────────────────────────────────────────────
// Returns people that `userId` follows, newest first.

export async function getFollowing(params: {
  userId:  string
  cursor?: string
  limit?:  number
}): Promise<FollowListResult> {
  const { userId, cursor, limit = 20 } = params

  let q = supabase
    .from('follows')
    .select('followee_id, created_at')
    .eq('follower_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (cursor) q = q.lt('created_at', cursor)

  const { data: rows, error } = await q
  if (error) throw new Error(error.message)

  if (!rows || rows.length === 0) return { items: [], nextCursor: null, hasMore: false }

  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)
  const ids     = page.map(r => r.followee_id as string)

  const { data: profiles } = await supabase
    .from('profiles')
    .select('user_id, display_name, username, avatar_url, is_verified')
    .in('user_id', ids)

  const profileMap = Object.fromEntries((profiles ?? []).map(p => [p.user_id, p]))

  const items: ProfileSummary[] = page.map(r => {
    const p = profileMap[r.followee_id as string]
    return {
      userId:      r.followee_id as string,
      displayName: p?.display_name ?? '',
      username:    p?.username     ?? '',
      avatarUrl:   p?.avatar_url   ?? null,
      isVerified:  p?.is_verified  ?? false,
      followedAt:  r.created_at   as string,
    }
  })

  const nextCursor = hasMore ? (page[page.length - 1].created_at as string) : null
  return { items, nextCursor, hasMore }
}

// ── getFollowStatus ───────────────────────────────────────────────────────────

export async function getFollowStatus(
  viewerId: string,
  targetId: string,
): Promise<{ isFollowing: boolean }> {
  const { data } = await supabase
    .from('follows')
    .select('follower_id')
    .eq('follower_id', viewerId)
    .eq('followee_id', targetId)
    .limit(1)

  return { isFollowing: (data?.length ?? 0) > 0 }
}
