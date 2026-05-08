import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin } from '../../middleware/guards'
import { audit } from '../../lib/audit.service'

export const adminCrisisRouter = new Hono()

adminCrisisRouter.use('*', authMiddleware, requireAdmin)

const CRISIS_FLAGS = [
  'system.uploads_enabled',
  'system.payments_enabled',
  'system.streaming_enabled',
  'system.crisis_mode',
] as const

const activateSchema = z.object({
  reason: z.string().min(10, 'Reason must be at least 10 characters'),
})

// ─── POST /api/admin/crisis-mode/activate ────────────────────────────────────

adminCrisisRouter.post('/activate', zValidator('json', activateSchema), async (c) => {
  const { reason } = c.req.valid('json')
  const adminId    = c.get('userId')
  const now        = new Date().toISOString()

  // Disable all system flags and enable crisis_mode master flag
  const updates = CRISIS_FLAGS.map(key => ({
    key,
    enabled:    key === 'system.crisis_mode' ? true : false,
    updated_at: now,
  }))

  for (const update of updates) {
    await supabase.from('feature_flags')
      .update({ enabled: update.enabled, updated_at: now })
      .eq('key', update.key)
  }

  await audit({
    action:     'crisis_mode.activated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'system',
    targetId:   'crisis_mode',
    after:      { reason, activated_at: now },
  })

  return c.json({
    data: {
      active: true,
      activatedAt: now,
      reason,
      disabledFlags: ['uploads', 'payments', 'streaming'],
    },
  })
})

// ─── POST /api/admin/crisis-mode/deactivate ──────────────────────────────────

adminCrisisRouter.post('/deactivate', async (c) => {
  const adminId = c.get('userId')
  const now     = new Date().toISOString()

  // Re-enable all system flags and disable crisis_mode master flag
  const updates = CRISIS_FLAGS.map(key => ({
    key,
    enabled:    key === 'system.crisis_mode' ? false : true,
    updated_at: now,
  }))

  for (const update of updates) {
    await supabase.from('feature_flags')
      .update({ enabled: update.enabled, updated_at: now })
      .eq('key', update.key)
  }

  await audit({
    action:     'crisis_mode.deactivated',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'system',
    targetId:   'crisis_mode',
    after:      { deactivated_at: now },
  })

  return c.json({
    data: {
      active: false,
      deactivatedAt: now,
      restoredFlags: ['uploads', 'payments', 'streaming'],
    },
  })
})

// ─── GET /api/admin/crisis-mode/status ───────────────────────────────────────

adminCrisisRouter.get('/status', async (c) => {
  const { data: flags } = await supabase
    .from('feature_flags')
    .select('key, enabled, updated_at')
    .in('key', [...CRISIS_FLAGS])

  const flagMap = Object.fromEntries((flags ?? []).map(f => [f.key, f.enabled]))

  return c.json({
    data: {
      crisisMode:        flagMap['system.crisis_mode']       ?? false,
      uploadsEnabled:    flagMap['system.uploads_enabled']   ?? true,
      paymentsEnabled:   flagMap['system.payments_enabled']  ?? true,
      streamingEnabled:  flagMap['system.streaming_enabled'] ?? true,
    },
  })
})
