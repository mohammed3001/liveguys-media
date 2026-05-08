import { describe, it, expect, vi, beforeEach } from 'vitest'

// vi.hoisted ensures these exist before vi.mock factories run
const { rpcMock, chainLimit, chainIn } = vi.hoisted(() => ({
  rpcMock:    vi.fn(),
  chainLimit: vi.fn(),
  chainIn:    vi.fn(),
}))

const chain = {
  select: vi.fn().mockReturnThis(),
  eq:     vi.fn().mockReturnThis(),
  in:     chainIn,
  order:  vi.fn().mockReturnThis(),
  limit:  chainLimit,
  lt:     vi.fn().mockReturnThis(),
}

vi.mock('../lib/supabase', () => ({
  supabase: { rpc: rpcMock, from: vi.fn(() => chain) },
}))

vi.mock('../lib/cache', () => ({
  invalidateFollowingFeed: vi.fn().mockResolvedValue(undefined),
  followingFeedKey:        vi.fn().mockReturnValue('feed:following:u1:start'),
  getCached:               vi.fn().mockResolvedValue(null),
  setCached:               vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import { invalidateFollowingFeed } from '../lib/cache'
import { audit }                   from '../lib/audit.service'
import {
  followUser,
  unfollowUser,
  getFollowStatus,
  getFollowers,
  getFollowing,
} from '../social/social.service'

beforeEach(() => {
  vi.clearAllMocks()
  chain.select.mockReturnThis()
  chain.eq.mockReturnThis()
  chain.order.mockReturnThis()
  chain.lt.mockReturnThis()
  chainIn.mockReturnThis()
  chainLimit.mockReturnThis()
})

// ─── followUser ───────────────────────────────────────────────────────────────

describe('followUser', () => {
  it('returns FOLLOWED and audits on a new follow', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'FOLLOWED', error: null })
    const result = await followUser('u1', 'u2')
    expect(result).toEqual({ status: 'FOLLOWED' })
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'social.followed' }))
    expect(invalidateFollowingFeed).toHaveBeenCalledWith('u1')
  })

  it('returns ALREADY_FOLLOWING without auditing or invalidating cache', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'ALREADY_FOLLOWING', error: null })
    const result = await followUser('u1', 'u2')
    expect(result).toEqual({ status: 'ALREADY_FOLLOWING' })
    expect(audit).not.toHaveBeenCalled()
    expect(invalidateFollowingFeed).not.toHaveBeenCalled()
  })

  it('throws 422 on SELF_FOLLOW', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'SELF_FOLLOW', error: null })
    await expect(followUser('u1', 'u1')).rejects.toMatchObject({ status: 422, code: 'SELF_FOLLOW' })
    expect(audit).not.toHaveBeenCalled()
  })

  it('throws 403 on BLOCKED', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'BLOCKED', error: null })
    await expect(followUser('u1', 'u2')).rejects.toMatchObject({ status: 403, code: 'BLOCKED' })
  })

  it('throws 404 on USER_NOT_FOUND', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'USER_NOT_FOUND', error: null })
    await expect(followUser('u1', 'u2')).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  it('throws 422 on USER_INACTIVE', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'USER_INACTIVE', error: null })
    await expect(followUser('u1', 'u2')).rejects.toMatchObject({ status: 422, code: 'USER_INACTIVE' })
  })

  it('throws 500 when rpc returns a database error', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'db error' } })
    await expect(followUser('u1', 'u2')).rejects.toMatchObject({ status: 500 })
  })
})

// ─── unfollowUser ─────────────────────────────────────────────────────────────

describe('unfollowUser', () => {
  it('returns UNFOLLOWED and audits', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'UNFOLLOWED', error: null })
    const result = await unfollowUser('u1', 'u2')
    expect(result).toEqual({ status: 'UNFOLLOWED' })
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'social.unfollowed' }))
    expect(invalidateFollowingFeed).toHaveBeenCalledWith('u1')
  })

  it('returns NOT_FOLLOWING without side effects', async () => {
    rpcMock.mockResolvedValueOnce({ data: 'NOT_FOLLOWING', error: null })
    const result = await unfollowUser('u1', 'u2')
    expect(result).toEqual({ status: 'NOT_FOLLOWING' })
    expect(audit).not.toHaveBeenCalled()
    expect(invalidateFollowingFeed).not.toHaveBeenCalled()
  })
})

// ─── getFollowStatus ──────────────────────────────────────────────────────────

describe('getFollowStatus', () => {
  it('returns isFollowing: true when a follow row exists', async () => {
    chainLimit.mockResolvedValueOnce({ data: [{ follower_id: 'u1' }], error: null })
    expect(await getFollowStatus('u1', 'u2')).toEqual({ isFollowing: true })
  })

  it('returns isFollowing: false when no follow row', async () => {
    chainLimit.mockResolvedValueOnce({ data: [], error: null })
    expect(await getFollowStatus('u1', 'u2')).toEqual({ isFollowing: false })
  })
})

// ─── getFollowers ─────────────────────────────────────────────────────────────

describe('getFollowers', () => {
  it('returns empty when user has no followers', async () => {
    chainLimit.mockResolvedValueOnce({ data: [], error: null })
    expect(await getFollowers({ userId: 'u1' })).toEqual({ items: [], nextCursor: null, hasMore: false })
  })

  it('maps profile data and returns correct shape', async () => {
    chainLimit.mockResolvedValueOnce({
      data: [{ follower_id: 'u2', created_at: '2025-01-01T00:00:00Z' }],
      error: null,
    })
    chainIn.mockResolvedValueOnce({
      data: [{ user_id: 'u2', display_name: 'Bob', username: 'bob', avatar_url: null, is_verified: false }],
      error: null,
    })

    const r = await getFollowers({ userId: 'u1' })
    expect(r.items).toHaveLength(1)
    expect(r.items[0]).toMatchObject({ userId: 'u2', displayName: 'Bob', username: 'bob', isVerified: false })
    expect(r.nextCursor).toBeNull()
    expect(r.hasMore).toBe(false)
  })

  it('sets hasMore and nextCursor when results exceed limit', async () => {
    // limit=20 means we fetch 21; 21 rows → hasMore=true
    const rows = Array.from({ length: 21 }, (_, i) => ({
      follower_id: `u${i + 2}`,
      created_at:  `2025-01-01T00:00:0${i % 10}Z`,
    }))
    chainLimit.mockResolvedValueOnce({ data: rows, error: null })
    chainIn.mockResolvedValueOnce({ data: [], error: null })

    const r = await getFollowers({ userId: 'u1', limit: 20 })
    expect(r.hasMore).toBe(true)
    expect(r.items).toHaveLength(20)
    expect(r.nextCursor).toBe(rows[19].created_at)
  })
})

// ─── getFollowing ─────────────────────────────────────────────────────────────

describe('getFollowing', () => {
  it('returns empty when user follows nobody', async () => {
    chainLimit.mockResolvedValueOnce({ data: [], error: null })
    expect(await getFollowing({ userId: 'u1' })).toEqual({ items: [], nextCursor: null, hasMore: false })
  })

  it('maps followee profiles correctly', async () => {
    chainLimit.mockResolvedValueOnce({
      data: [{ followee_id: 'u3', created_at: '2025-02-01T00:00:00Z' }],
      error: null,
    })
    chainIn.mockResolvedValueOnce({
      data: [{ user_id: 'u3', display_name: 'Alice', username: 'alice', avatar_url: 'https://x.com/a.png', is_verified: true }],
      error: null,
    })

    const r = await getFollowing({ userId: 'u1' })
    expect(r.items[0]).toMatchObject({ userId: 'u3', displayName: 'Alice', isVerified: true })
  })
})
