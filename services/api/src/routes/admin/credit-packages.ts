import { Hono }       from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z }          from 'zod'
import { supabase }   from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'

export const adminCreditPackagesRouter = new Hono()

adminCreditPackagesRouter.use('*', authMiddleware, requireAdmin)

const createPackageSchema = z.object({
  name:               z.string().min(1).max(100),
  credits:            z.number().int().positive(),
  price_usd:          z.number().positive(),
  currency:           z.string().length(3).default('USD'),
  is_active:          z.boolean().default(true),
  sort_order:         z.number().int().default(0),
  gateway_product_id: z.string().optional(),
})

const updatePackageSchema = z.object({
  name:               z.string().min(1).max(100).optional(),
  credits:            z.number().int().positive().optional(),
  price_usd:          z.number().positive().optional(),
  currency:           z.string().length(3).optional(),
  is_active:          z.boolean().optional(),
  sort_order:         z.number().int().optional(),
  gateway_product_id: z.string().nullable().optional(),
})

// ─── GET /api/admin/credit-packages ──────────────────────────────────────────

adminCreditPackagesRouter.get('/', async (c) => {
  const { data, error } = await supabase
    .from('credit_packages')
    .select('id, name, credits, price_usd, currency, gateway_product_id, is_active, sort_order, created_at')
    .order('sort_order', { ascending: true })

  if (error) return c.json({ error: { code: 'QUERY_ERROR', message: error.message } }, 500)

  return c.json({ data })
})

// ─── POST /api/admin/credit-packages ─────────────────────────────────────────

adminCreditPackagesRouter.post(
  '/',
  zValidator('json', createPackageSchema),
  async (c) => {
    const adminId = c.get('userId')
    const body    = c.req.valid('json')

    const { data, error } = await supabase
      .from('credit_packages')
      .insert(body)
      .select('id, name, credits, price_usd, currency, gateway_product_id, is_active, sort_order, created_at')
      .single()

    if (error) return c.json({ error: { code: 'INSERT_ERROR', message: error.message } }, 500)

    await audit({
      action:     'credit_package.created',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'credit_package',
      targetId:   data.id,
      after:      body,
    })

    return c.json({ data }, 201)
  }
)

// ─── PATCH /api/admin/credit-packages/:id ────────────────────────────────────

adminCreditPackagesRouter.patch(
  '/:id',
  zValidator('json', updatePackageSchema),
  async (c) => {
    const packageId = c.req.param('id')
    const adminId   = c.get('userId')
    const body      = c.req.valid('json')

    const { data: before } = await supabase
      .from('credit_packages')
      .select('id, name, credits, price_usd, currency, gateway_product_id, is_active, sort_order')
      .eq('id', packageId)
      .single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Credit package not found' } }, 404)

    const { data, error } = await supabase
      .from('credit_packages')
      .update(body)
      .eq('id', packageId)
      .select('id, name, credits, price_usd, currency, gateway_product_id, is_active, sort_order, created_at')
      .maybeSingle()

    if (error || !data) return c.json({ error: { code: 'UPDATE_ERROR', message: error?.message ?? 'Update failed' } }, 500)

    await audit({
      action:     'credit_package.updated',
      actorType:  'admin',
      actorId:    adminId,
      targetType: 'credit_package',
      targetId:   packageId,
      before,
      after:      body,
    })

    return c.json({ data })
  }
)

// ─── POST /api/admin/credit-packages/:id/activate ────────────────────────────

adminCreditPackagesRouter.post('/:id/activate', async (c) => {
  const packageId = c.req.param('id')
  const adminId   = c.get('userId')

  const { data: before } = await supabase
    .from('credit_packages')
    .select('is_active')
    .eq('id', packageId)
    .single()

  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Credit package not found' } }, 404)

  await supabase
    .from('credit_packages')
    .update({ is_active: true })
    .eq('id', packageId)

  await audit({
    action:     'credit_package.activated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'credit_package',
    targetId:   packageId,
    before:     { is_active: before.is_active },
    after:      { is_active: true },
  })

  return c.json({ data: { success: true } })
})

// ─── POST /api/admin/credit-packages/:id/deactivate ──────────────────────────

adminCreditPackagesRouter.post('/:id/deactivate', async (c) => {
  const packageId = c.req.param('id')
  const adminId   = c.get('userId')

  const { data: before } = await supabase
    .from('credit_packages')
    .select('is_active')
    .eq('id', packageId)
    .single()

  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Credit package not found' } }, 404)

  await supabase
    .from('credit_packages')
    .update({ is_active: false })
    .eq('id', packageId)

  await audit({
    action:     'credit_package.deactivated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'credit_package',
    targetId:   packageId,
    before:     { is_active: before.is_active },
    after:      { is_active: false },
  })

  return c.json({ data: { success: true } })
})

// ─── DELETE /api/admin/credit-packages/:id ───────────────────────────────────

adminCreditPackagesRouter.delete('/:id', async (c) => {
  const packageId = c.req.param('id')
  const adminId   = c.get('userId')

  const { data: before } = await supabase
    .from('credit_packages')
    .select('id, name, credits, price_usd')
    .eq('id', packageId)
    .maybeSingle()

  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Credit package not found' } }, 404)

  const { error } = await supabase
    .from('credit_packages')
    .delete()
    .eq('id', packageId)

  if (error) return c.json({ error: { code: 'DELETE_ERROR', message: error.message } }, 500)

  await audit({
    action:     'credit_package.deleted',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'credit_package',
    targetId:   packageId,
    before,
    after:      null,
  })

  return c.json({ data: { success: true } })
})
