import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { diditService } from '../kyc/didit.service'
import { supabase } from '../lib/supabase'
import { authMiddleware } from '../middleware/auth'
import { audit } from '../lib/audit.service'

export const kycRouter = new Hono()

// All KYC routes require auth
kycRouter.use('*', authMiddleware)

const startSchema = z.object({
  workflowId: z.string().uuid().optional(),
})

// POST /api/kyc/start
kycRouter.post('/start', zValidator('json', startSchema), async (c) => {
  const { workflowId } = c.req.valid('json')
  const userId   = c.get('userId')
  const country  = c.get('userCountry')

  // Creators only
  const role = c.get('userRole')
  if (role !== 'creator' && role !== 'admin') {
    return c.json({ error: { code: 'INSUFFICIENT_ROLE', message: 'Only creators can submit KYC' } }, 403)
  }

  // Block if already approved
  const { data: user } = await supabase
    .from('users')
    .select('kyc_status')
    .eq('id', userId)
    .single()

  if (user?.kyc_status === 'approved') {
    return c.json({ data: { alreadyApproved: true, kycStatus: 'approved' } })
  }

  // Block if already has pending / processing submission
  const { data: existing } = await supabase
    .from('kyc_submissions')
    .select('id, status, didit_session_id')
    .eq('user_id', userId)
    .in('status', ['pending', 'processing'])
    .order('submitted_at', { ascending: false })
    .limit(1)
    .single()

  if (existing) {
    return c.json({ data: { sessionId: existing.didit_session_id, alreadyPending: true } })
  }

  // Check retry limit
  const { count: retryCount } = await supabase
    .from('kyc_submissions')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'rejected')

  if ((retryCount ?? 0) >= 3) {
    return c.json({
      error: {
        code:    'KYC_MAX_RETRIES',
        message: 'Maximum KYC submission attempts reached. Contact support.',
      },
    }, 422)
  }

  // Resolve the right workflow for user's country
  let resolvedWorkflowId = workflowId
  if (!resolvedWorkflowId) {
    const { data: workflow } = await supabase
      .from('kyc_workflows')
      .select('id')
      .eq('is_active', true)
      .contains('country_codes', country ? [country] : [])
      .order('created_at', { ascending: true })
      .limit(1)
      .single()

    if (!workflow) {
      // Fallback to global workflow
      const { data: globalWorkflow } = await supabase
        .from('kyc_workflows')
        .select('id')
        .eq('is_active', true)
        .eq('country_codes', '{}')
        .limit(1)
        .single()
      resolvedWorkflowId = globalWorkflow?.id
    } else {
      resolvedWorkflowId = workflow.id
    }
  }

  if (!resolvedWorkflowId) {
    return c.json({ error: { code: 'NO_WORKFLOW', message: 'No active KYC workflow found' } }, 500)
  }

  const session = await diditService.createSession(userId, resolvedWorkflowId)
  return c.json({ data: session }, 201)
})

// GET /api/kyc/status
kycRouter.get('/status', async (c) => {
  const userId = c.get('userId')

  const [{ data: user }, { data: submission }, { data: eligibility }] = await Promise.all([
    supabase.from('users').select('kyc_status').eq('id', userId).single(),
    supabase
      .from('kyc_submissions')
      .select('id, status, submitted_at, reviewed_at, face_match_score, liveness_score')
      .eq('user_id', userId)
      .order('submitted_at', { ascending: false })
      .limit(1)
      .single(),
    supabase
      .from('creator_eligibility')
      .select('can_monetize, can_stream, can_adult_content, can_payout')
      .eq('user_id', userId)
      .single(),
  ])

  return c.json({
    data: {
      kycStatus:   user?.kyc_status ?? 'none',
      submission,
      eligibility: eligibility ?? { can_monetize: false, can_stream: true, can_adult_content: false, can_payout: false },
    },
  })
})

// GET /api/kyc/eligibility — quick check for the mobile app
kycRouter.get('/eligibility', async (c) => {
  const userId = c.get('userId')

  const { data } = await supabase
    .from('creator_eligibility')
    .select('*')
    .eq('user_id', userId)
    .single()

  await audit({
    action:    'eligibility.recalculated',
    actorType: 'user',
    actorId:   userId,
    targetType: 'user',
    targetId:  userId,
    after:     data,
  })

  return c.json({ data: data ?? { can_monetize: false, can_stream: true, can_adult_content: false, can_payout: false } })
})
