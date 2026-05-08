import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { authMiddleware } from '../middleware/auth'
import { requireAdmin } from '../middleware/guards'
import { audit } from '../lib/audit.service'

export const dmcaRouter = new Hono()

dmcaRouter.use('*', authMiddleware)

const submitSchema = z.object({
  assetId:       z.string().uuid().optional(),
  postId:        z.string().uuid().optional(),
  reason:        z.string().min(20, 'Reason must be at least 20 characters'),
  claimantName:  z.string().min(2).max(200),
  claimantEmail: z.string().email(),
}).refine(d => d.assetId ?? d.postId, { message: 'Either assetId or postId is required' })

// ─── POST /api/dmca — submit DMCA takedown notice ────────────────────────────

dmcaRouter.post('/', zValidator('json', submitSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')

  const { data, error } = await supabase
    .from('dmca_takedowns')
    .insert({
      asset_id:       body.assetId       ?? null,
      post_id:        body.postId        ?? null,
      reported_by:    userId,
      reason:         body.reason,
      claimant_name:  body.claimantName,
      claimant_email: body.claimantEmail,
      status:         'pending',
    })
    .select('id, status, created_at')
    .single()

  if (error) return c.json({ error: { code: 'SUBMIT_FAILED', message: error.message } }, 500)

  await audit({
    action:     'dmca.submitted',
    actorType:  'user',
    actorId:    userId,
    targetType: body.postId ? 'post' : 'asset',
    targetId:   (body.postId ?? body.assetId) as string,
    after:      { claimantEmail: body.claimantEmail, reason: body.reason },
  })

  return c.json({ data }, 201)
})

// ─── GET /api/dmca — admin: list all takedowns ───────────────────────────────

dmcaRouter.get('/', requireAdmin, async (c) => {
  const status = c.req.query('status') ?? 'pending'
  const limit  = Math.min(Number(c.req.query('limit')  ?? 50), 100)
  const cursor = c.req.query('cursor')

  let q = supabase
    .from('dmca_takedowns')
    .select('id, asset_id, post_id, reported_by, actioned_by, reason, claimant_name, claimant_email, status, actioned_at, created_at')
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (cursor) q = q.lt('created_at', cursor)

  const { data, error } = await q
  if (error) return c.json({ error: { code: 'FETCH_FAILED', message: error.message } }, 500)

  const list = data ?? []
  return c.json({
    data: list,
    meta: {
      cursor: list.length === limit ? list[list.length - 1]?.created_at : null,
      hasMore: list.length === limit,
    },
  })
})

// ─── PATCH /api/dmca/:id — admin: action a takedown ──────────────────────────

const actionSchema = z.object({
  status: z.enum(['actioned', 'disputed', 'resolved']),
})

dmcaRouter.patch('/:id', requireAdmin, zValidator('json', actionSchema), async (c) => {
  const id      = c.req.param('id')
  const { status } = c.req.valid('json')
  const adminId = c.get('userId')

  const { data: existing } = await supabase
    .from('dmca_takedowns').select('id, status').eq('id', id).single()

  if (!existing) return c.json({ error: { code: 'NOT_FOUND', message: 'Takedown notice not found' } }, 404)

  const { data, error } = await supabase
    .from('dmca_takedowns')
    .update({
      status,
      actioned_by: adminId,
      actioned_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single()

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit({
    action:     'dmca.actioned',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'dmca_takedown',
    targetId:   id,
    before:     { status: existing.status },
    after:      { status },
  })

  return c.json({ data })
})
