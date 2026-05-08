import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { supabase }       from '../../lib/supabase'
import { getAccessLog }   from '../../streaming/private-room.service'

export const adminStreamingRouter = new Hono()

adminStreamingRouter.use('*', authMiddleware, requireAdmin)

// ─── GET /api/admin/streaming/sessions ────────────────────────────────────────

adminStreamingRouter.get('/sessions', async (c) => {
  const status = c.req.query('status') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 50), 100)
  const cursor = c.req.query('cursor') ?? undefined

  let q = supabase
    .from('live_sessions')
    .select(`
      id, title, status, is_private, viewer_count, peak_viewer_count,
      gift_total_credits, started_at, ended_at, created_at, creator_id,
      users!creator_id ( profiles ( display_name, username, avatar_url ) )
    `)
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (status) q = q.eq('status', status)
  if (cursor) q = q.lt('created_at', cursor)

  const { data, error } = await q
  if (error) return c.json({ error: { code: 'DB_ERROR', message: error.message } }, 500)

  const rows    = data ?? []
  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)

  return c.json({
    data: {
      items:      page,
      nextCursor: hasMore && page.length > 0 ? page[page.length - 1].created_at : null,
      hasMore,
    },
  })
})

// ─── GET /api/admin/streaming/sessions/:id ────────────────────────────────────

adminStreamingRouter.get('/sessions/:id', async (c) => {
  const sessionId = c.req.param('id')

  const [{ data: session }, { data: gifts }, { data: chat }] = await Promise.all([
    supabase
      .from('live_sessions')
      .select(`
        *,
        users!creator_id ( profiles ( display_name, username, avatar_url, is_verified ) )
      `)
      .eq('id', sessionId)
      .single(),
    supabase
      .from('gift_transactions')
      .select('id, credits_spent, creator_cut_credits, sent_at, gift_catalog!gift_id ( name ), users!sender_id ( profiles ( username ) )')
      .eq('session_id', sessionId)
      .order('sent_at', { ascending: false })
      .limit(20),
    supabase
      .from('live_chat_messages')
      .select('id, message, is_hidden, sent_at, users!user_id ( profiles ( username ) )')
      .eq('session_id', sessionId)
      .order('sent_at', { ascending: false })
      .limit(50),
  ])

  if (!session) return c.json({ error: { code: 'NOT_FOUND', message: 'Session not found' } }, 404)

  return c.json({ data: { session, recentGifts: gifts ?? [], recentChat: chat ?? [] } })
})

// ─── GET /api/admin/streaming/sessions/:id/private-access ────────────────────

adminStreamingRouter.get('/sessions/:id/private-access', async (c) => {
  const log = await getAccessLog(c.req.param('id'))
  return c.json({ data: log })
})

// ─── Gift catalog management ──────────────────────────────────────────────────

const giftSchema = z.object({
  name:             z.string().min(1).max(100),
  slug:             z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
  iconUrl:          z.string().url().optional(),
  creditsCost:      z.number().int().min(1),
  creatorCreditPct: z.number().min(0).max(100).default(80),
  sortOrder:        z.number().int().min(0).default(0),
})

// POST /api/admin/streaming/gifts/catalog
adminStreamingRouter.post('/gifts/catalog', zValidator('json', giftSchema), async (c) => {
  const body = c.req.valid('json')

  const { data, error } = await supabase
    .from('gift_catalog')
    .insert({
      name:               body.name,
      slug:               body.slug,
      icon_url:           body.iconUrl ?? null,
      credits_cost:       body.creditsCost,
      creator_credit_pct: body.creatorCreditPct,
      sort_order:         body.sortOrder,
    })
    .select('*')
    .single()

  if (error) {
    if (error.code === '23505') {
      return c.json({ error: { code: 'CONFLICT', message: `Slug '${body.slug}' is already in use` } }, 409)
    }
    return c.json({ error: { code: 'DB_ERROR', message: error.message } }, 500)
  }

  return c.json({ data }, 201)
})

// PATCH /api/admin/streaming/gifts/catalog/:id
const giftUpdateSchema = giftSchema.partial()

adminStreamingRouter.patch('/gifts/catalog/:id', zValidator('json', giftUpdateSchema), async (c) => {
  const id   = c.req.param('id')
  const body = c.req.valid('json')

  const update: Record<string, unknown> = {}
  if (body.name             !== undefined) update.name               = body.name
  if (body.slug             !== undefined) update.slug               = body.slug
  if (body.iconUrl          !== undefined) update.icon_url           = body.iconUrl
  if (body.creditsCost      !== undefined) update.credits_cost       = body.creditsCost
  if (body.creatorCreditPct !== undefined) update.creator_credit_pct = body.creatorCreditPct
  if (body.sortOrder        !== undefined) update.sort_order         = body.sortOrder

  const { data, error } = await supabase
    .from('gift_catalog')
    .update(update)
    .eq('id', id)
    .select('*')
    .single()

  if (error) return c.json({ error: { code: 'DB_ERROR', message: error.message } }, 500)
  if (!data) return c.json({ error: { code: 'NOT_FOUND', message: 'Gift not found' } }, 404)

  return c.json({ data })
})

// DELETE /api/admin/streaming/gifts/catalog/:id  — soft deactivate
adminStreamingRouter.delete('/gifts/catalog/:id', async (c) => {
  const id = c.req.param('id')

  const { data, error } = await supabase
    .from('gift_catalog')
    .update({ is_active: false })
    .eq('id', id)
    .select('id, is_active')
    .single()

  if (error) return c.json({ error: { code: 'DB_ERROR', message: error.message } }, 500)
  if (!data) return c.json({ error: { code: 'NOT_FOUND', message: 'Gift not found' } }, 404)

  return c.json({ data: { success: true, id } })
})
