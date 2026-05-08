import { Hono }       from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z }          from 'zod'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'

export const adminGiftsRouter = new Hono()

adminGiftsRouter.use('*', authMiddleware, requireAdmin)

const createGiftSchema = z.object({
  name:               z.string().min(1).max(100),
  slug:               z.string().min(1).max(100).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  credits_cost:       z.number().int().positive(),
  creator_credit_pct: z.number().min(0).max(100),
  sort_order:         z.number().int().default(0),
  icon_url:           z.string().url().optional(),
})

const updateGiftSchema = z.object({
  name:               z.string().min(1).max(100).optional(),
  slug:               z.string().min(1).max(100).regex(/^[a-z0-9-]+$/).optional(),
  credits_cost:       z.number().int().positive().optional(),
  creator_credit_pct: z.number().min(0).max(100).optional(),
  sort_order:         z.number().int().optional(),
  icon_url:           z.string().url().nullable().optional(),
})

// ─── GET /api/admin/gifts ─────────────────────────────────────────────────────

adminGiftsRouter.get('/', async (c) => {
  const { data, error } = await supabase
    .from('gift_catalog')
    .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, is_active, sort_order, created_at')
    .order('sort_order', { ascending: true })

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  return c.json({ data })
})

// ─── POST /api/admin/gifts ────────────────────────────────────────────────────

adminGiftsRouter.post(
  '/',
  zValidator('json', createGiftSchema),
  async (c) => {
    const adminId = c.get('userId')
    const body    = c.req.valid('json')

    const { data, error } = await supabase
      .from('gift_catalog')
      .insert({ ...body, is_active: true })
      .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, is_active, sort_order, created_at')
      .single()

    if (error) {
      if (error.code === '23505') {
        return c.json({ error: { code: 'CONFLICT', message: 'A gift with this slug already exists' } }, 409)
      }
      return c.json({ error: { code: 'INSERT_ERROR', message: error.message } }, 500)
    }

    await audit({
      action:     'gift.created',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'gift',
      targetId:   data.id,
      after:      body,
    })

    return c.json({ data }, 201)
  }
)

// ─── PATCH /api/admin/gifts/:id ───────────────────────────────────────────────

adminGiftsRouter.patch(
  '/:id',
  zValidator('json', updateGiftSchema),
  async (c) => {
    const giftId  = c.req.param('id')
    const adminId = c.get('userId')
    const body    = c.req.valid('json')

    const { data: before } = await supabase
      .from('gift_catalog')
      .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, is_active, sort_order')
      .eq('id', giftId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Gift not found' } }, 404)

    const { data, error } = await supabase
      .from('gift_catalog')
      .update(body)
      .eq('id', giftId)
      .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, is_active, sort_order, created_at')
      .maybeSingle()

    if (error || !data) return c.json({ error: { code: 'UPDATE_ERROR', message: error?.message ?? 'Update failed' } }, 500)

    await audit({
      action:     'gift.updated',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'gift',
      targetId:   giftId,
      before,
      after:      body,
    })

    return c.json({ data })
  }
)

// ─── POST /api/admin/gifts/:id/activate ──────────────────────────────────────

adminGiftsRouter.post('/:id/activate', async (c) => {
  const giftId  = c.req.param('id')
  const adminId = c.get('userId')

  const { data: before } = await supabase
    .from('gift_catalog')
    .select('is_active')
    .eq('id', giftId)
    .single()

  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Gift not found' } }, 404)

  await supabase
    .from('gift_catalog')
    .update({ is_active: true })
    .eq('id', giftId)

  await audit({
    action:     'gift.activated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'gift',
    targetId:   giftId,
    before:     { is_active: before.is_active },
    after:      { is_active: true },
  })

  return c.json({ data: { success: true } })
})

// ─── POST /api/admin/gifts/:id/deactivate ────────────────────────────────────

adminGiftsRouter.post('/:id/deactivate', async (c) => {
  const giftId  = c.req.param('id')
  const adminId = c.get('userId')

  const { data: before } = await supabase
    .from('gift_catalog')
    .select('is_active')
    .eq('id', giftId)
    .single()

  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Gift not found' } }, 404)

  await supabase
    .from('gift_catalog')
    .update({ is_active: false })
    .eq('id', giftId)

  await audit({
    action:     'gift.deactivated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'gift',
    targetId:   giftId,
    before:     { is_active: before.is_active },
    after:      { is_active: false },
  })

  return c.json({ data: { success: true } })
})
