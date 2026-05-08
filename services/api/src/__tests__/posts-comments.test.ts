import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, mockFrom, mockRpc, passThrough, passThroughFactory } = vi.hoisted(() => {
  const passThrough        = vi.fn(async (_c: unknown, next: () => Promise<void>) => { await next() })
  const passThroughFactory = vi.fn(() => passThrough)
  return {
    chainSingle:      vi.fn(),
    mockFrom:         vi.fn(),
    mockRpc:          vi.fn(),
    passThrough,
    passThroughFactory,
  }
})

const chain: Record<string, unknown> = {
  select:      vi.fn(),
  eq:          vi.fn(),
  is:          vi.fn(),
  in:          vi.fn(),
  insert:      vi.fn(),
  order:       vi.fn(),
  limit:       vi.fn(),
  lt:          vi.fn(),
  single:      chainSingle,
  maybeSingle: vi.fn(),
}

function resetChain() {
  for (const key of ['select', 'eq', 'is', 'insert', 'order', 'limit', 'lt']) {
    ;(chain[key] as ReturnType<typeof vi.fn>).mockReset().mockReturnThis()
  }
  // .in() is the terminal call for profile lookups — default to empty result
  ;(chain.in as ReturnType<typeof vi.fn>).mockReset().mockResolvedValue({ data: [], error: null })
  chainSingle.mockReset()
  ;(chain.maybeSingle as ReturnType<typeof vi.fn>).mockReset()
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom, rpc: mockRpc },
}))

const POST_ID    = '11111111-1111-1111-1111-111111111111'
const CREATOR_ID = '22222222-2222-2222-2222-222222222222'
const VIEWER_ID  = '33333333-3333-3333-3333-333333333333'

vi.mock('../middleware/auth', () => ({
  authMiddleware: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId',      VIEWER_ID)
    c.set('userRole',    'viewer')
    c.set('userCountry', 'IQ')
    await next()
  }),
}))

vi.mock('../middleware/guards', () => ({
  requireAdmin:           passThrough,
  requireEligibility:     passThroughFactory,
  requireGatewaySupports: passThroughFactory,
  requireRole:            passThroughFactory,
}))

vi.mock('../lib/rate-limit', () => ({
  rateLimit: () => passThrough,
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../monetization/subscription.service', () => ({
  checkSubscriptionAccess: vi.fn(),
}))

vi.mock('../monetization/ppv.service', () => ({
  checkPpvAccess: vi.fn(),
}))

vi.mock('../posts/post.service', () => ({
  createPost:      vi.fn(),
  getProfilePosts: vi.fn(),
  getPost:         vi.fn(),
}))

vi.mock('../feed/feed.service', () => ({
  getFeed:               vi.fn(),
  getFollowingFeed:      vi.fn(),
  invalidateFeedForUser: vi.fn(),
}))

import app from '../app'
import { checkSubscriptionAccess } from '../monetization/subscription.service'
import { checkPpvAccess }          from '../monetization/ppv.service'
import { audit }                   from '../lib/audit.service'

const publicPost = { creator_id: CREATOR_ID, visibility: 'public', moderation_status: 'approved', deleted_at: null }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function authHeader() {
  return { Authorization: 'Bearer test-token' }
}

function mockPostLookup(post: Record<string, unknown> | null) {
  // The first from('posts').select(...).eq(...).single() call in resolvePostAccess
  chainSingle.mockResolvedValueOnce({ data: post, error: null })
}

function mockCommentsList(items: unknown[] = []) {
  // GET comments: from('comments').select().eq().is().is().order().order().limit()
  // Returns { data: items, error: null } from the final .limit() call
  ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: items, error: null })
}

function mockCommentInsert(comment: Record<string, unknown>) {
  // POST comment: insert → select → single
  chainSingle.mockResolvedValueOnce({ data: comment, error: null })
}

// ─── GET /api/posts/:id/comments ─────────────────────────────────────────────

describe('GET /api/posts/:id/comments', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
  })

  it('returns comments for a public post (unauthenticated)', async () => {
    const comments = [
      { id: 'c1', body: 'Hello!', profile: { username: 'user1' }, created_at: '2026-01-01T00:00:00Z' },
    ]
    mockPostLookup(publicPost)
    mockCommentsList(comments)

    const res = await app.request(`/api/posts/${POST_ID}/comments`)
    expect(res.status).toBe(200)
    const json = await res.json() as { data: { items: unknown[]; nextCursor: unknown } }
    expect(json.data.items).toHaveLength(1)
    expect(json.data.nextCursor).toBeNull()
  })

  it('returns empty list when no comments exist', async () => {
    mockPostLookup(publicPost)
    mockCommentsList([])

    const res  = await app.request(`/api/posts/${POST_ID}/comments`)
    const json = await res.json() as { data: { items: unknown[] } }
    expect(res.status).toBe(200)
    expect(json.data.items).toHaveLength(0)
  })

  it('returns 404 for a deleted post', async () => {
    mockPostLookup({ ...publicPost, deleted_at: '2026-01-01T00:00:00Z' })

    const res = await app.request(`/api/posts/${POST_ID}/comments`)
    expect(res.status).toBe(404)
  })

  it('returns 404 when post not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })

    const res = await app.request(`/api/posts/${POST_ID}/comments`)
    expect(res.status).toBe(404)
  })

  it('returns 401 for subscribers-only post when unauthenticated', async () => {
    mockPostLookup({ ...publicPost, visibility: 'subscribers' })

    const res = await app.request(`/api/posts/${POST_ID}/comments`)
    expect(res.status).toBe(401)
  })

  it('returns 403 for subscribers-only post when viewer is not subscribed', async () => {
    mockPostLookup({ ...publicPost, visibility: 'subscribers' })
    vi.mocked(checkSubscriptionAccess).mockResolvedValueOnce(false)

    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      headers: authHeader(),
    })
    expect(res.status).toBe(403)
    const json = await res.json() as { error: { code: string } }
    expect(json.error.code).toBe('SUBSCRIPTION_REQUIRED')
  })

  it('returns comments for subscribers-only post when viewer is subscribed', async () => {
    mockPostLookup({ ...publicPost, visibility: 'subscribers' })
    vi.mocked(checkSubscriptionAccess).mockResolvedValueOnce(true)
    mockCommentsList([{ id: 'c1', body: 'Nice!', profile: { username: 'fan' }, created_at: '2026-01-01T00:00:00Z' }])

    const res  = await app.request(`/api/posts/${POST_ID}/comments`, { headers: authHeader() })
    const json = await res.json() as { data: { items: unknown[] } }
    expect(res.status).toBe(200)
    expect(json.data.items).toHaveLength(1)
  })

  it('returns 403 for PPV post when viewer has not purchased', async () => {
    mockPostLookup({ ...publicPost, visibility: 'ppv' })
    vi.mocked(checkPpvAccess).mockResolvedValueOnce(false)

    const res  = await app.request(`/api/posts/${POST_ID}/comments`, { headers: authHeader() })
    const json = await res.json() as { error: { code: string } }
    expect(res.status).toBe(403)
    expect(json.error.code).toBe('PURCHASE_REQUIRED')
  })

  it('allows creator to read their own PPV post comments', async () => {
    // Auth mock sets userId = VIEWER_ID, but post creator_id = VIEWER_ID here
    mockPostLookup({ ...publicPost, visibility: 'ppv', creator_id: VIEWER_ID })
    mockCommentsList([])

    const res = await app.request(`/api/posts/${POST_ID}/comments`, { headers: authHeader() })
    expect(res.status).toBe(200)
    expect(vi.mocked(checkPpvAccess)).not.toHaveBeenCalled()
  })

  it('supports cursor pagination via nextCursor', async () => {
    const items = Array.from({ length: 30 }, (_, i) => ({
      id: `c${i}`, body: `Comment ${i}`, profile: { username: 'u' },
      created_at: new Date(2026, 0, 1, 0, i).toISOString(),
    }))
    mockPostLookup(publicPost)
    ;(chain.limit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: items, error: null })

    const res  = await app.request(`/api/posts/${POST_ID}/comments?limit=30`)
    const json = await res.json() as { data: { items: unknown[]; nextCursor: string } }
    expect(res.status).toBe(200)
    expect(json.data.items).toHaveLength(30)
    expect(json.data.nextCursor).toBeTruthy()
  })
})

// ─── POST /api/posts/:id/comments ────────────────────────────────────────────

describe('POST /api/posts/:id/comments', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    resetChain()
    mockFrom.mockReturnValue(chain)
  })

  const newComment = {
    id: 'cc1', body: 'Great post!', parent_id: null,
    created_at: '2026-01-01T00:00:00Z',
    profile: { display_name: 'Viewer', username: 'viewer', avatar_url: null },
  }

  it('creates a comment on a public post', async () => {
    mockPostLookup(publicPost)
    chainSingle.mockResolvedValueOnce({ data: newComment, error: null })

    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Great post!' }),
    })
    expect(res.status).toBe(201)
    const json = await res.json() as { data: { id: string; body: string } }
    expect(json.data.body).toBe('Great post!')
  })

  it('calls audit with post.commented after successful comment', async () => {
    mockPostLookup(publicPost)
    chainSingle.mockResolvedValueOnce({ data: newComment, error: null })

    await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Nice!' }),
    })
    expect(vi.mocked(audit)).toHaveBeenCalledWith(expect.objectContaining({
      action:    'post.commented',
      actorType: 'user',
      actorId:   VIEWER_ID,
      targetType: 'post',
      targetId:   POST_ID,
    }))
  })

  it('returns 401 when unauthenticated (no auth header → userId empty)', async () => {
    // No auth header → the postsRouter middleware sets userId = '' (empty string)
    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Try comment' }),
    })
    expect(res.status).toBe(401)
  })

  it('returns 403 when subscriber-only post and viewer not subscribed', async () => {
    mockPostLookup({ ...publicPost, visibility: 'subscribers' })
    vi.mocked(checkSubscriptionAccess).mockResolvedValueOnce(false)

    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Sneaky comment' }),
    })
    expect(res.status).toBe(403)
    const json = await res.json() as { error: { code: string } }
    expect(json.error.code).toBe('SUBSCRIPTION_REQUIRED')
  })

  it('returns 422 when body is empty', async () => {
    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: '' }),
    })
    expect(res.status).toBe(400)
  })

  it('returns 422 when body exceeds 1000 chars', async () => {
    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'x'.repeat(1001) }),
    })
    expect(res.status).toBe(400)
  })

  it('supports parentId for reply comments', async () => {
    const PARENT_ID = '44444444-4444-4444-4444-444444444444'
    mockPostLookup(publicPost)
    chainSingle.mockResolvedValueOnce({ data: { ...newComment, parent_id: PARENT_ID }, error: null })

    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Reply!', parentId: PARENT_ID }),
    })
    expect(res.status).toBe(201)
  })

  it('does not call audit when DB insert fails', async () => {
    mockPostLookup(publicPost)
    chainSingle.mockResolvedValueOnce({ data: null, error: { message: 'DB error' } })

    const res = await app.request(`/api/posts/${POST_ID}/comments`, {
      method:  'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body:    JSON.stringify({ body: 'Hello' }),
    })
    expect(res.status).toBe(500)
    expect(vi.mocked(audit)).not.toHaveBeenCalled()
  })
})
