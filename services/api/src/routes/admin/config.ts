import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin } from '../../middleware/guards'
import { audit } from '../../lib/audit.service'

export const adminConfigRouter = new Hono()

adminConfigRouter.use('*', authMiddleware, requireAdmin)

// ─── PATCH /api/admin/config/app-config/:key — update an app_config value ────
// Must be registered BEFORE /:key to avoid being shadowed

const appConfigPatchSchema = z.object({
  value: z.unknown(),
})

adminConfigRouter.patch('/app-config/:key', zValidator('json', appConfigPatchSchema), async (c) => {
  const key     = c.req.param('key')
  const { value } = c.req.valid('json')
  const adminId = c.get('userId')

  const { data: existing } = await supabase
    .from('app_config')
    .select('key, value, is_secret')
    .eq('key', key)
    .single()

  if (!existing) return c.json({ error: { code: 'NOT_FOUND', message: `Config key '${key}' not found` } }, 404)
  if (existing.is_secret) return c.json({ error: { code: 'FORBIDDEN', message: 'Cannot update secret config via API' } }, 403)

  const { data, error } = await supabase
    .from('app_config')
    .update({ value, updated_at: new Date().toISOString() })
    .eq('key', key)
    .select()
    .maybeSingle()

  if (error || !data) return c.json({ error: { code: 'UPDATE_FAILED', message: error?.message ?? 'Update failed' } }, 500)

  await audit({
    action:     'config.updated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'app_config',
    targetId:   key,
    before:     { value: existing.value },
    after:      { value },
  })

  return c.json({ data })
})

// ─── GET /api/admin/config — list all feature flags ──────────────────────────

adminConfigRouter.get('/', async (c) => {
  const { data, error } = await supabase
    .from('feature_flags')
    .select('key, is_enabled, description, updated_at')
    .order('key')

  if (error) return c.json({ error: { code: 'FETCH_FAILED', message: error.message } }, 500)

  return c.json({ data: data ?? [] })
})

// ─── PATCH /api/admin/config/:key ────────────────────────────────────────────

const configPatchSchema = z.object({
  is_enabled: z.boolean(),
})

adminConfigRouter.patch('/:key', zValidator('json', configPatchSchema), async (c) => {
  const key        = c.req.param('key')
  const { is_enabled } = c.req.valid('json')
  const adminId    = c.get('userId')

  const { data: existing } = await supabase
    .from('feature_flags').select('key, is_enabled').eq('key', key).single()

  if (!existing) return c.json({ error: { code: 'NOT_FOUND', message: `Config key '${key}' not found` } }, 404)

  const { data, error } = await supabase
    .from('feature_flags')
    .update({ is_enabled, updated_at: new Date().toISOString() })
    .eq('key', key)
    .select()
    .maybeSingle()

  if (error || !data) return c.json({ error: { code: 'UPDATE_FAILED', message: error?.message ?? 'Update failed' } }, 500)

  await audit({
    action:     'config.updated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'feature_flag',
    targetId:   key,
    before:     { is_enabled: existing.is_enabled },
    after:      { is_enabled },
  })

  return c.json({ data })
})
