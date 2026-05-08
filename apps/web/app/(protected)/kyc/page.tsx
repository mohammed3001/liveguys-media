import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { EligibilityStatus } from '@/components/eligibility-status'
import { KycStartButton } from '@/components/kyc-start-button'

const KYC_MESSAGES: Record<string, { title: string; body: string; color: string }> = {
  none:          { title: 'Identity verification required',  body: 'Verify your identity to unlock monetization, payouts, and adult content.',     color: 'text-gray-400' },
  pending:       { title: 'Verification submitted',          body: 'Your documents have been submitted. We\'ll notify you when the review is complete.', color: 'text-yellow-400' },
  processing:    { title: 'Under review',                    body: 'Our system is processing your documents. This usually takes a few minutes.',   color: 'text-blue-400' },
  manual_review: { title: 'Manual review in progress',       body: 'A human reviewer is checking your documents. This may take up to 24 hours.',   color: 'text-orange-400' },
  approved:      { title: 'Identity verified ✓',             body: 'Your account is fully verified. All creator features are unlocked.',            color: 'text-green-400' },
  rejected:      { title: 'Verification rejected',           body: 'Your submission was rejected. Please re-submit with a valid document.',         color: 'text-red-400' },
  expired:       { title: 'Verification expired',            body: 'Your verification has expired. Please re-submit your documents.',               color: 'text-gray-400' },
}

export default async function KycPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: dbUser } = await supabase
    .from('users').select('role, kyc_status, operational_state').eq('id', user.id).single()

  if (dbUser?.role === 'viewer') {
    redirect('/onboarding')
  }

  const [{ data: eligibility }, { data: submission }] = await Promise.all([
    supabase.from('creator_eligibility').select('*').eq('user_id', user.id).single(),
    supabase.from('kyc_submissions')
      .select('id, status, submitted_at, reviewed_at, face_match_score, liveness_score, retry_count')
      .eq('user_id', user.id)
      .order('submitted_at', { ascending: false })
      .limit(1).single(),
  ])

  const kycStatus  = dbUser?.kyc_status ?? 'none'
  const msg        = KYC_MESSAGES[kycStatus] ?? KYC_MESSAGES.none
  const canSubmit  = ['none', 'rejected', 'expired'].includes(kycStatus)
  const apiUrl     = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

  return (
    <div className="max-w-xl mx-auto py-10 px-4 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Identity Verification</h1>
        <p className="text-gray-400 mt-1 text-sm">Powered by Didit — takes 2–5 minutes</p>
      </div>

      {/* Current status */}
      <div className="glass rounded-2xl p-6">
        <div className={`text-lg font-semibold ${msg.color}`}>{msg.title}</div>
        <p className="text-gray-400 text-sm mt-2">{msg.body}</p>

        {submission && (
          <div className="mt-4 pt-4 border-t border-gray-800 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-gray-600">Submitted</span>
              <div className="text-gray-300 mt-0.5">
                {new Date(submission.submitted_at).toLocaleDateString()}
              </div>
            </div>
            {submission.face_match_score != null && (
              <div>
                <span className="text-gray-600">Face match</span>
                <div className="text-gray-300 mt-0.5">
                  {Math.round(Number(submission.face_match_score) * 100)}%
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Eligibility tiles */}
      <EligibilityStatus
        kycStatus={kycStatus}
        operationalState={dbUser?.operational_state ?? 'active'}
        eligibility={eligibility}
      />

      {/* CTA */}
      {canSubmit && (
        <div className="glass rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-medium text-white">Start verification</h2>
          <ul className="text-sm text-gray-400 space-y-1.5">
            <li>• Government-issued ID (passport or national ID)</li>
            <li>• Selfie matching your ID photo</li>
            <li>• Liveness check (blink or turn head)</li>
          </ul>
          <KycStartButton apiUrl={apiUrl} />
          <p className="text-gray-600 text-xs text-center">
            Your data is encrypted and processed securely by Didit.
          </p>
        </div>
      )}
    </div>
  )
}
