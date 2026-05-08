import { createHmac } from 'node:crypto'
import { supabase } from '../lib/supabase'
import { audit } from '../lib/audit.service'

/*
 * KYC lifecycle (driven by Didit webhooks):
 *
 * none ──► pending ──► processing ──► approved
 *                              └──► rejected  (retry allowed, max 3)
 *                              └──► manual_review ──► approved / rejected
 * approved ──► expired (TTL, handled by cron)
 */

interface DiditSession {
  sessionId:    string
  sessionToken: string   // used by Flutter SDK v3 DiditSdk.startVerification(token)
  sessionUrl:   string   // web fallback
  expiresAt:    string
}

interface DiditWebhookPayload {
  session_id: string
  status: 'approved' | 'declined' | 'expired' | 'review'
  vendor_data?: string
  document?: {
    type: string
    country: string
    first_name?: string
    last_name?: string
    date_of_birth?: string
    nationality?: string
  }
  face_match?: { score: number }
  liveness?: { score: number }
}

const STATUS_MAP: Record<string, string> = {
  approved: 'approved',
  declined: 'rejected',
  expired:  'expired',
  review:   'manual_review',
}

export class DiditService {
  private readonly baseUrl    = process.env.DIDIT_BASE_URL    ?? 'https://verification.didit.me'
  private readonly clientId   = process.env.DIDIT_CLIENT_ID   ?? ''
  private readonly clientSecret = process.env.DIDIT_CLIENT_SECRET ?? ''
  private readonly webhookSecret = process.env.DIDIT_WEBHOOK_SECRET ?? ''

  private async getAccessToken(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/auth/v2/token/`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:    new URLSearchParams({
        client_id:     this.clientId,
        client_secret: this.clientSecret,
        grant_type:    'client_credentials',
      }),
    })
    if (!res.ok) throw new Error(`Didit auth failed: ${res.status}`)
    const data = await res.json() as { access_token: string }
    return data.access_token
  }

  async createSession(userId: string, workflowId: string): Promise<DiditSession> {
    const token = await this.getAccessToken()

    const res = await fetch(`${this.baseUrl}/v1/session/`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body:    JSON.stringify({
        vendor_data:  userId,
        workflow_id:  workflowId,
        callback:     `${process.env.API_URL ?? 'http://localhost:4800'}/webhooks/didit`,
      }),
    })

    if (!res.ok) {
      const err = await res.json() as { detail?: string }
      throw new Error(`Didit session creation failed: ${err.detail ?? res.status}`)
    }

    const data = await res.json() as { session_id: string; url: string; expires_at: string }

    await supabase.from('kyc_submissions').insert({
      user_id:          userId,
      didit_session_id: data.session_id,
      status:           'pending',
      expires_at:       data.expires_at,
    })

    await audit({
      action:    'kyc.submitted',
      actorType: 'user',
      actorId:   userId,
      targetType: 'kyc_submission',
      after:     { diditSessionId: data.session_id, workflowId },
    })

    return { sessionId: data.session_id, sessionToken: data.session_id, sessionUrl: data.url, expiresAt: data.expires_at }
  }

  async handleWebhook(payload: DiditWebhookPayload): Promise<void> {
    const newStatus = STATUS_MAP[payload.status] ?? 'pending'

    const updates: Record<string, unknown> = {
      status:       newStatus,
      reviewed_at:  new Date().toISOString(),
      didit_result: payload,
    }

    if (payload.document) {
      updates.doc_type           = payload.document.type
      updates.country_of_issue   = payload.document.country
      updates.extracted_name     = [payload.document.first_name, payload.document.last_name].filter(Boolean).join(' ')
      updates.extracted_dob      = payload.document.date_of_birth
      updates.extracted_nationality = payload.document.nationality
    }
    if (payload.face_match) updates.face_match_score = payload.face_match.score
    if (payload.liveness)   updates.liveness_score   = payload.liveness.score

    const { error: updateErr } = await supabase
      .from('kyc_submissions')
      .update(updates)
      .eq('didit_session_id', payload.session_id)

    if (updateErr) throw new Error(`KYC submission update failed: ${updateErr.message}`)

    // Fetch submission to get user_id
    const { data: submission } = await supabase
      .from('kyc_submissions')
      .select('id, user_id, retry_count')
      .eq('didit_session_id', payload.session_id)
      .single()

    if (!submission) return

    const auditAction = newStatus === 'approved'      ? 'kyc.approved'
                      : newStatus === 'rejected'      ? 'kyc.rejected'
                      : newStatus === 'expired'       ? 'kyc.expired'
                      : newStatus === 'manual_review' ? 'kyc.manual_review'
                      :                                 'kyc.processing'

    await audit({
      action:    auditAction,
      actorType: 'webhook',
      targetType: 'kyc_submission',
      targetId:  submission.id,
      before:    { status: 'processing' },
      after:     { status: newStatus, faceScore: payload.face_match?.score, livenessScore: payload.liveness?.score },
    })

    // Propagate final statuses to users.kyc_status (triggers eligibility recalc via DB trigger)
    if (['approved', 'rejected', 'expired'].includes(newStatus)) {
      await supabase
        .from('users')
        .update({ kyc_status: newStatus as 'approved' | 'rejected' | 'expired' })
        .eq('id', submission.user_id)
    }

    // Write to kyc_audit_trail
    await supabase.from('kyc_audit_trail').insert({
      submission_id: submission.id,
      action:        `status_changed_to_${newStatus}`,
      actor_type:    'didit_webhook',
      after_status:  newStatus,
      notes:         `face_match=${payload.face_match?.score ?? 'n/a'} liveness=${payload.liveness?.score ?? 'n/a'}`,
    })
  }

  // Verifies Didit HMAC-SHA256 signature
  verifySignature(rawBody: string, signatureHeader: string): boolean {
    if (!this.webhookSecret) return true // dev mode: skip verification
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex')
    return expected === signatureHeader
  }
}

export const diditService = new DiditService()
