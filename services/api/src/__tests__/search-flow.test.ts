/**
 * S2-05 — Search Flow (critical path)
 *
 * Tests GET /api/search:
 *   - Empty query → immediate empty response
 *   - Meilisearch available → returns results with source: 'meilisearch'
 *   - Meilisearch unavailable → falls back to Postgres with source: 'postgres_fallback'
 *   - type filter (posts / creators / streams)
 *   - limit capped at 50
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFrom, mockSearchPosts, mockSearchCreators, mockSearchStreams } = vi.hoisted(() => ({
  mockFrom:          vi.fn(),
  mockSearchPosts:   vi.fn(),
  mockSearchCreators: vi.fn(),
  mockSearchStreams:  vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../lib/search', () => ({
  initSearchIndexes: vi.fn().mockResolvedValue(undefined),
  searchPosts:       mockSearchPosts,
  searchCreators:    mockSearchCreators,
  searchStreams:     mockSearchStreams,
  upsertPost:        vi.fn(),
  deletePost:        vi.fn(),
  upsertCreator:     vi.fn(),
  deleteCreator:     vi.fn(),
  upsertStream:      vi.fn(),
  deleteStream:      vi.fn(),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/redis', () => ({
  redis: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}))

import app from '../app'

const POST_HIT    = { id: 'p1', caption: 'hello world', creator_username: 'alice' }
const CREATOR_HIT = { id: 'c1', username: 'alice', display_name: 'Alice' }
const STREAM_HIT  = { id: 's1', title: 'Morning Live', creator_username: 'alice' }

beforeEach(() => {
  vi.resetAllMocks()
  mockSearchPosts.mockResolvedValue({ hits: [POST_HIT] })
  mockSearchCreators.mockResolvedValue({ hits: [CREATOR_HIT] })
  mockSearchStreams.mockResolvedValue({ hits: [STREAM_HIT] })
})

// ─── 1. Empty query ───────────────────────────────────────────────────────────

describe('GET /api/search — empty query', () => {
  it('returns empty results immediately when q is absent', async () => {
    const res  = await app.request('/api/search')
    const json = await res.json() as { data: { posts: unknown[]; creators: unknown[]; streams: unknown[]; source: string } }

    expect(res.status).toBe(200)
    expect(json.data.posts).toHaveLength(0)
    expect(json.data.creators).toHaveLength(0)
    expect(json.data.streams).toHaveLength(0)
    expect(json.data.source).toBe('empty')
    // Meilisearch should NOT be called for empty queries
    expect(mockSearchPosts).not.toHaveBeenCalled()
  })

  it('returns empty results when q is whitespace only', async () => {
    const res  = await app.request('/api/search?q=   ')
    const json = await res.json() as { data: { source: string } }

    expect(res.status).toBe(200)
    expect(json.data.source).toBe('empty')
    expect(mockSearchPosts).not.toHaveBeenCalled()
  })
})

// ─── 2. Meilisearch available ─────────────────────────────────────────────────

describe('GET /api/search — Meilisearch path', () => {
  it('returns all three types with source: meilisearch for type=all', async () => {
    const res  = await app.request('/api/search?q=hello&type=all')
    const json = await res.json() as { data: { posts: unknown[]; creators: unknown[]; streams: unknown[]; source: string } }

    expect(res.status).toBe(200)
    expect(json.data.source).toBe('meilisearch')
    expect(json.data.posts).toHaveLength(1)
    expect(json.data.creators).toHaveLength(1)
    expect(json.data.streams).toHaveLength(1)
  })

  it('only calls searchPosts when type=posts', async () => {
    const res  = await app.request('/api/search?q=test&type=posts')
    const json = await res.json() as { data: { posts: unknown[]; creators: unknown[]; streams: unknown[] } }

    expect(res.status).toBe(200)
    expect(mockSearchPosts).toHaveBeenCalledOnce()
    expect(mockSearchCreators).not.toHaveBeenCalled()
    expect(mockSearchStreams).not.toHaveBeenCalled()
    expect(json.data.creators).toHaveLength(0)
    expect(json.data.streams).toHaveLength(0)
  })

  it('only calls searchCreators when type=creators', async () => {
    const res  = await app.request('/api/search?q=alice&type=creators')
    const json = await res.json() as { data: { creators: unknown[] } }

    expect(res.status).toBe(200)
    expect(mockSearchCreators).toHaveBeenCalledOnce()
    expect(mockSearchPosts).not.toHaveBeenCalled()
    expect(mockSearchStreams).not.toHaveBeenCalled()
    expect(json.data.creators).toHaveLength(1)
  })

  it('only calls searchStreams when type=streams', async () => {
    await app.request('/api/search?q=live&type=streams')

    expect(mockSearchStreams).toHaveBeenCalledOnce()
    expect(mockSearchPosts).not.toHaveBeenCalled()
    expect(mockSearchCreators).not.toHaveBeenCalled()
  })

  it('passes the query string to Meilisearch', async () => {
    await app.request('/api/search?q=morning+stream&type=streams')

    expect(mockSearchStreams).toHaveBeenCalledWith('morning stream', expect.any(Number))
  })

  it('caps limit at 50 even when client requests more', async () => {
    await app.request('/api/search?q=test&limit=999')

    expect(mockSearchPosts).toHaveBeenCalledWith('test', 50)
  })

  it('uses default limit 20 when not specified', async () => {
    await app.request('/api/search?q=test')

    expect(mockSearchPosts).toHaveBeenCalledWith('test', 20)
  })
})

// ─── 3. Meilisearch fallback to Postgres ─────────────────────────────────────

describe('GET /api/search — Postgres fallback', () => {
  beforeEach(() => {
    // Meilisearch throws → route falls back to Postgres
    mockSearchPosts.mockRejectedValue(new Error('Meilisearch connection refused'))
    mockSearchCreators.mockRejectedValue(new Error('Meilisearch connection refused'))
    mockSearchStreams.mockRejectedValue(new Error('Meilisearch connection refused'))
  })

  it('returns source: postgres_fallback when Meilisearch is unavailable', async () => {
    // Mock Postgres fallback queries
    const pgChain = {
      select:  vi.fn().mockReturnThis(),
      ilike:   vi.fn().mockReturnThis(),
      or:      vi.fn().mockReturnThis(),
      eq:      vi.fn().mockReturnThis(),
      is:      vi.fn().mockReturnThis(),
      order:   vi.fn().mockReturnThis(),
      limit:   vi.fn().mockResolvedValue({ data: [] }),
    }
    mockFrom.mockReturnValue(pgChain)

    const res  = await app.request('/api/search?q=hello')
    const json = await res.json() as { data: { source: string } }

    expect(res.status).toBe(200)
    expect(json.data.source).toBe('postgres_fallback')
  })

  it('still returns 200 during fallback (no 500)', async () => {
    const pgChain = {
      select:  vi.fn().mockReturnThis(),
      ilike:   vi.fn().mockReturnThis(),
      or:      vi.fn().mockReturnThis(),
      eq:      vi.fn().mockReturnThis(),
      is:      vi.fn().mockReturnThis(),
      order:   vi.fn().mockReturnThis(),
      limit:   vi.fn().mockResolvedValue({ data: [] }),
    }
    mockFrom.mockReturnValue(pgChain)

    const res = await app.request('/api/search?q=test&type=all')
    expect(res.status).toBe(200)
  })

  it('falls back to Postgres ilike search against correct table and column', async () => {
    const postsChain = {
      select:  vi.fn().mockReturnThis(),
      ilike:   vi.fn().mockReturnThis(),
      or:      vi.fn().mockReturnThis(),
      eq:      vi.fn().mockReturnThis(),
      is:      vi.fn().mockReturnThis(),
      order:   vi.fn().mockReturnThis(),
      limit:   vi.fn().mockResolvedValue({ data: [{ id: 'p1', caption: 'test post', thumbnail_url: null, creator_id: 'c1', view_count: 10, like_count: 2, published_at: '2026-05-01', profiles: { username: 'alice', display_name: 'Alice' } }] }),
    }
    mockFrom.mockReturnValue(postsChain)

    const res  = await app.request('/api/search?q=test&type=posts')
    const json = await res.json() as { data: { posts: Record<string, unknown>[]; source: string } }

    expect(json.data.source).toBe('postgres_fallback')
    expect(postsChain.ilike).toHaveBeenCalledWith('caption', '%test%')
    // Profile join should be flattened
    expect(json.data.posts[0]!.creator_username).toBe('alice')
    expect(json.data.posts[0]!.profiles).toBeUndefined()
  })
})
