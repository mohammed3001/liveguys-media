import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, chainSelect, chainInsert, chainUpdate, chainDelete, chainUpsert, chainIn, chainGt, chainIs, chainEq, chainOrder, chainLimit, chainLt } = vi.hoisted(() => ({
  chainSingle: vi.fn(),
  chainSelect: vi.fn().mockReturnThis(),
  chainInsert: vi.fn().mockReturnThis(),
  chainUpdate: vi.fn().mockReturnThis(),
  chainDelete: vi.fn().mockReturnThis(),
  chainUpsert: vi.fn().mockReturnThis(),
  chainIn:     vi.fn().mockReturnThis(),
  chainGt:     vi.fn().mockReturnThis(),
  chainIs:     vi.fn().mockReturnThis(),
  chainEq:     vi.fn().mockReturnThis(),
  chainOrder:  vi.fn().mockReturnThis(),
  chainLimit:  vi.fn().mockReturnThis(),
  chainLt:     vi.fn().mockReturnThis(),
}))

const chain = {
  select:      chainSelect,
  insert:      chainInsert,
  update:      chainUpdate,
  delete:      chainDelete,
  upsert:      chainUpsert,
  eq:          chainEq,
  in:          chainIn,
  gt:          chainGt,
  is:          chainIs,
  lt:          chainLt,
  order:       chainOrder,
  limit:       chainLimit,
  single:      chainSingle,
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: vi.fn(() => chain) },
}))

vi.mock('../lib/rate-limit', () => ({
  rateLimit: () => (_c: unknown, next: () => Promise<void>) => next(),
}))

vi.mock('../middleware/auth', () => ({
  authMiddleware: (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('userId', 'user-viewer')
    return next()
  },
}))

vi.mock('../middleware/guards', () => ({
  requireAdmin: (_c: unknown, next: () => Promise<void>) => next(),
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

import { supabase } from '../lib/supabase'
import { audit }    from '../lib/audit.service'
import { storiesRouter }      from '../routes/stories'
import { adminStoriesRouter } from '../routes/admin/stories'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resetChain() {
  vi.resetAllMocks()
  chain.eq.mockReturnThis()
  chain.in.mockReturnThis()
  chain.gt.mockReturnThis()
  chain.is.mockReturnThis()
  chain.lt.mockReturnThis()
  chain.order.mockReturnThis()
  chain.limit.mockReturnThis()
  chain.insert.mockReturnThis()
  chain.update.mockReturnThis()
  chain.delete.mockReturnThis()
  chain.upsert.mockReturnThis()
  chainSelect.mockReturnThis()
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue(chain)
}

function req(method: string, path: string, body?: unknown) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
}

// ─── POST /api/stories ────────────────────────────────────────────────────────

describe('POST /api/stories', () => {
  beforeEach(resetChain)

  it('creates a story and returns 201', async () => {
    const story = {
      id: 's1', creator_id: 'user-viewer', media_url: 'https://cdn.test/img.jpg',
      media_type: 'image', thumbnail_url: null, caption: null, view_count: 0,
      created_at: '2026-05-07T00:00:00Z', expires_at: '2026-05-08T00:00:00Z',
    }
    chainSingle.mockResolvedValueOnce({ data: story, error: null })

    const res = await storiesRouter.fetch(req('POST', '/', {
      media_url: 'https://cdn.test/img.jpg', media_type: 'image',
    }))

    expect(res.status).toBe(201)
    const body = await res.json() as { data: typeof story }
    expect(body.data.id).toBe('s1')
  })

  it('returns 400 for invalid media_type', async () => {
    const res = await storiesRouter.fetch(req('POST', '/', {
      media_url: 'https://cdn.test/img.jpg', media_type: 'gif',
    }))
    expect(res.status).toBe(400)
  })

  it('returns 500 on supabase error', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: { message: 'db error' } })

    const res = await storiesRouter.fetch(req('POST', '/', {
      media_url: 'https://cdn.test/img.jpg', media_type: 'image',
    }))
    expect(res.status).toBe(500)
  })
})

// ─── GET /api/stories/creator/:userId ────────────────────────────────────────

describe('GET /api/stories/creator/:userId', () => {
  beforeEach(resetChain)

  it('returns active stories for a creator', async () => {
    const stories = [
      { id: 's1', creator_id: 'creator-1', media_url: 'https://cdn.test/1.jpg', media_type: 'image', view_count: 5 },
    ]
    chainOrder.mockResolvedValueOnce({ data: stories, error: null })

    const res = await storiesRouter.fetch(req('GET', '/creator/creator-1'))
    expect(res.status).toBe(200)
    const body = await res.json() as { data: { stories: typeof stories } }
    expect(body.data.stories).toHaveLength(1)
    expect(body.data.stories[0].id).toBe('s1')
  })

  it('returns empty array when no stories', async () => {
    chainOrder.mockResolvedValueOnce({ data: null, error: null })

    const res = await storiesRouter.fetch(req('GET', '/creator/nobody'))
    expect(res.status).toBe(200)
    const body = await res.json() as { data: { stories: unknown[] } }
    expect(body.data.stories).toHaveLength(0)
  })
})

// ─── POST /api/stories/:id/view ───────────────────────────────────────────────

describe('POST /api/stories/:id/view', () => {
  beforeEach(resetChain)

  it('records a view for a valid story', async () => {
    // story lookup
    chainSingle.mockResolvedValueOnce({ data: { id: 's1', creator_id: 'creator-1' }, error: null })
    // upsert
    chainUpsert.mockResolvedValueOnce({ error: null })

    const res = await storiesRouter.fetch(req('POST', '/s1/view'))
    expect(res.status).toBe(200)
    const body = await res.json() as { data: { viewed: boolean } }
    expect(body.data.viewed).toBe(true)
  })

  it('skips view when creator views own story', async () => {
    // Return creator_id === viewer (user-viewer from mock auth)
    chainSingle.mockResolvedValueOnce({ data: { id: 's1', creator_id: 'user-viewer' }, error: null })

    const res = await storiesRouter.fetch(req('POST', '/s1/view'))
    expect(res.status).toBe(200)
    // upsert should NOT be called
    expect(chain.upsert).not.toHaveBeenCalled()
  })

  it('returns 404 when story not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })

    const res = await storiesRouter.fetch(req('POST', '/missing/view'))
    expect(res.status).toBe(404)
  })
})

// ─── DELETE /api/stories/:id ──────────────────────────────────────────────────

describe('DELETE /api/stories/:id', () => {
  beforeEach(resetChain)

  it('soft-deletes own story', async () => {
    // ownership check
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'user-viewer' }, error: null })
    // update
    chainEq.mockResolvedValueOnce({ error: null })

    const res = await storiesRouter.fetch(req('DELETE', '/s1'))
    expect(res.status).toBe(204)
  })

  it('returns 403 when trying to delete someone else\'s story', async () => {
    chainSingle.mockResolvedValueOnce({ data: { creator_id: 'other-user' }, error: null })

    const res = await storiesRouter.fetch(req('DELETE', '/s1'))
    expect(res.status).toBe(403)
  })

  it('returns 404 when story not found', async () => {
    chainSingle.mockResolvedValueOnce({ data: null, error: null })

    const res = await storiesRouter.fetch(req('DELETE', '/missing'))
    expect(res.status).toBe(404)
  })
})

// ─── Admin: POST /api/admin/stories/:id/hide ─────────────────────────────────

describe('POST /api/admin/stories/:id/hide', () => {
  beforeEach(resetChain)

  it('hides a story and calls audit', async () => {
    chainEq.mockResolvedValueOnce({ error: null })

    const res = await adminStoriesRouter.fetch(req('POST', '/s1/hide', {
      reason: 'Violates community guidelines',
    }))

    expect(res.status).toBe(200)
    expect(vi.mocked(audit)).toHaveBeenCalledWith('story.hidden', 'user-viewer', {
      storyId: 's1', reason: 'Violates community guidelines',
    })
  })

  it('returns 400 when reason is too short', async () => {
    const res = await adminStoriesRouter.fetch(req('POST', '/s1/hide', { reason: 'bad' }))
    expect(res.status).toBe(400)
  })
})

// ─── Admin: POST /api/admin/stories/:id/approve ──────────────────────────────

describe('POST /api/admin/stories/:id/approve', () => {
  beforeEach(resetChain)

  it('approves a story and calls audit', async () => {
    chainEq.mockResolvedValueOnce({ error: null })

    const res = await adminStoriesRouter.fetch(req('POST', '/s1/approve', {
      reason: 'Content reviewed and approved by moderator',
    }))

    expect(res.status).toBe(200)
    expect(vi.mocked(audit)).toHaveBeenCalledWith('story.approved', 'user-viewer', {
      storyId: 's1', reason: 'Content reviewed and approved by moderator',
    })
  })
})

// ─── Admin: DELETE /api/admin/stories/:id ────────────────────────────────────

describe('DELETE /api/admin/stories/:id', () => {
  beforeEach(resetChain)

  it('hard-deletes a story and calls audit', async () => {
    chainEq.mockResolvedValueOnce({ error: null })

    const res = await adminStoriesRouter.fetch(req('DELETE', '/s1', {
      reason: 'CSAM detected — immediate removal required',
    }))

    expect(res.status).toBe(204)
    expect(vi.mocked(audit)).toHaveBeenCalledWith('story.deleted', 'user-viewer', {
      storyId: 's1', reason: 'CSAM detected — immediate removal required',
    })
  })
})
