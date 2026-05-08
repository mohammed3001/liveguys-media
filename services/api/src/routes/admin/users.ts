import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { supabase } from '../../lib/supabase'
import { authMiddleware, invalidateUserCache } from '../../middleware/auth'
import { requireAdmin } from '../../middleware/guards'
import { audit } from '../../lib/audit.service'

export const adminUsersRouter = new Hono()

adminUsersRouter.use('*', authMiddleware, requireAdmin)

// Reason is mandatory on every mutating admin action
const withReason = z.object({ reason: z.string().min(10, 'Reason must be at least 10 characters') })

// ─── POST /api/admin/users/:id/freeze ─────────────────────────────────────────

adminUsersRouter.post(
  '/:id/freeze',
  zValidator('json', withReason),
  async (c) => {
    const targetId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    const { data: before } = await supabase
      .from('users')
      .select('operational_state, is_frozen')
      .eq('id', targetId).single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)
    if (before.is_frozen) return c.json({ error: { code: 'ALREADY_FROZEN', message: 'User is already frozen' } }, 409)

    await supabase.from('users').update({
      is_frozen:     true,
      frozen_reason: reason,
      frozen_at:     new Date().toISOString(),
      frozen_by:     adminId,
    }).eq('id', targetId)

    await audit({
      action:    'user.frozen',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { operational_state: before.operational_state },
      after:     { is_frozen: true, frozen_reason: reason },
    })

    await invalidateUserCache(targetId)
    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/users/:id/unfreeze ───────────────────────────────────────

adminUsersRouter.post(
  '/:id/unfreeze',
  zValidator('json', withReason),
  async (c) => {
    const targetId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    const { data: before } = await supabase
      .from('users')
      .select('operational_state, is_frozen')
      .eq('id', targetId).single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)

    await supabase.from('users').update({
      is_frozen:     false,
      frozen_reason: null,
      frozen_at:     null,
      frozen_by:     null,
    }).eq('id', targetId)

    await audit({
      action:    'user.unfrozen',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { operational_state: before.operational_state },
      after:     { is_frozen: false, unfreeze_reason: reason },
    })

    await invalidateUserCache(targetId)
    return c.json({ data: { success: true } })
  }
)

// ─── POST /api/admin/users/:id/ban ────────────────────────────────────────────

adminUsersRouter.post(
  '/:id/ban',
  zValidator('json', withReason),
  async (c) => {
    const targetId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    // Cannot ban another admin
    const { data: target } = await supabase
      .from('users').select('role, operational_state').eq('id', targetId).single()

    if (!target) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)
    if (target.role === 'admin') return c.json({ error: { code: 'FORBIDDEN', message: 'Cannot ban an admin' } }, 403)

    await supabase.from('users').update({ is_active: false }).eq('id', targetId)

    await audit({
      action:    'user.banned',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { operational_state: target.operational_state },
      after:     { is_active: false, ban_reason: reason },
    })

    await invalidateUserCache(targetId)
    return c.json({ data: { success: true, reason } })
  }
)

// ─── POST /api/admin/users/:id/kyc-override ───────────────────────────────────

const kycOverrideSchema = withReason.extend({
  status: z.enum(['approved', 'rejected', 'none']),
})

adminUsersRouter.post(
  '/:id/kyc-override',
  zValidator('json', kycOverrideSchema),
  async (c) => {
    const targetId = c.req.param('id')
    const { status, reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    const { data: before } = await supabase
      .from('users').select('kyc_status').eq('id', targetId).single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)

    await supabase.from('users').update({ kyc_status: status }).eq('id', targetId)

    // Insert KYC audit trail entry
    const { data: submission } = await supabase
      .from('kyc_submissions')
      .select('id')
      .eq('user_id', targetId)
      .order('submitted_at', { ascending: false })
      .limit(1).single()

    if (submission) {
      await supabase.from('kyc_audit_trail').insert({
        submission_id: submission.id,
        action:        `admin_override_to_${status}`,
        actor_id:      adminId,
        actor_type:    'admin',
        before_status: before.kyc_status,
        after_status:  status,
        notes:         reason,
      })
    }

    await audit({
      action:    status === 'approved' ? 'kyc.approved' : 'kyc.rejected',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { kyc_status: before.kyc_status },
      after:     { kyc_status: status, reason },
    })

    await invalidateUserCache(targetId)
    return c.json({ data: { success: true, kycStatus: status } })
  }
)

// ─── POST /api/admin/users/:id/verify ────────────────────────────────────────

adminUsersRouter.post(
  '/:id/verify',
  zValidator('json', withReason),
  async (c) => {
    const targetId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    const { data: before } = await supabase
      .from('profiles').select('is_verified, display_name').eq('user_id', targetId).single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Profile not found' } }, 404)
    if (before.is_verified) return c.json({ error: { code: 'ALREADY_VERIFIED', message: 'Already verified' } }, 409)

    await supabase.from('profiles').update({ is_verified: true }).eq('user_id', targetId)

    await audit({
      action:    'profile.verified',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { is_verified: false },
      after:     { is_verified: true, reason },
    })

    return c.json({ data: { success: true } })
  }
)

// ─── POST /api/admin/users/:id/unverify ──────────────────────────────────────

adminUsersRouter.post(
  '/:id/unverify',
  zValidator('json', withReason),
  async (c) => {
    const targetId = c.req.param('id')
    const { reason } = c.req.valid('json')
    const adminId  = c.get('userId')

    const { data: before } = await supabase
      .from('profiles').select('is_verified').eq('user_id', targetId).single()

    if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Profile not found' } }, 404)
    if (!before.is_verified) return c.json({ error: { code: 'NOT_VERIFIED', message: 'Profile is not verified' } }, 409)

    await supabase.from('profiles').update({ is_verified: false }).eq('user_id', targetId)

    await audit({
      action:    'profile.unverified',
      actorType: 'admin',
      actorId:   adminId,
      targetType: 'user',
      targetId,
      before:    { is_verified: true },
      after:     { is_verified: false, reason },
    })

    return c.json({ data: { success: true } })
  }
)

// ─── GET /api/admin/users/:id ─────────────────────────────────────────────────

adminUsersRouter.get('/:id', async (c) => {
  const targetId = c.req.param('id')

  const [{ data: user }, { data: profile }, { data: eligibility }, { data: wallet },
         { data: submissions }, { data: auditLogs }] = await Promise.all([
    supabase.from('users')
      .select('id, email, phone, role, kyc_status, operational_state, is_active, is_frozen, frozen_reason, frozen_at, country_code, created_at')
      .eq('id', targetId).single(),
    supabase.from('profiles')
      .select('display_name, username, bio, avatar_url, is_creator, is_verified, follower_count, onboarding_progress')
      .eq('user_id', targetId).single(),
    supabase.from('creator_eligibility')
      .select('*').eq('user_id', targetId).single(),
    supabase.from('wallets')
      .select('balance_credits, balance_payable_usd, locked_balance')
      .eq('user_id', targetId).single(),
    supabase.from('kyc_submissions')
      .select('id, status, submitted_at, reviewed_at, face_match_score, liveness_score, doc_type, country_of_issue')
      .eq('user_id', targetId)
      .order('submitted_at', { ascending: false })
      .limit(5),
    supabase.from('admin_audit_logs')
      .select('action, actor_type, before, after, created_at')
      .eq('target_id', targetId)
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  if (!user) return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404)

  return c.json({ data: { user, profile, eligibility, wallet, submissions: submissions ?? [], auditLogs: auditLogs ?? [] } })
})
