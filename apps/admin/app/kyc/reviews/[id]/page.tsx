import { createClient }  from '@/lib/supabase/server'
import { notFound }       from 'next/navigation'
import Link               from 'next/link'
import { KycActionForm }  from './kyc-action-form'

interface KycUser {
  id:         string
  email:      string
  kyc_status: string
  created_at: string
  profiles:   { display_name: string; username: string; avatar_url: string | null } | null
}

const STATUS_BADGE: Record<string, string> = {
  pending:       'bg-yellow-900/50 text-yellow-400',
  manual_review: 'bg-blue-900/50 text-blue-400',
  approved:      'bg-green-900/50 text-green-400',
  rejected:      'bg-red-900/50 text-red-400',
  processing:    'bg-indigo-900/50 text-indigo-400',
}

function scoreColor(score: number | null): string {
  if (score === null) return 'text-gray-500'
  if (score >= 0.8)  return 'text-green-400'
  if (score >= 0.6)  return 'text-yellow-400'
  return 'text-red-400'
}

function ScoreBar({ score }: { score: number | null; }) {
  const pct = score !== null ? Math.round(score * 100) : 0
  const color = score === null ? 'bg-gray-700'
    : score >= 0.8 ? 'bg-green-500'
    : score >= 0.6 ? 'bg-yellow-500'
    : 'bg-red-500'
  return (
    <div
      className="w-full bg-gray-800 rounded-full h-1.5 mt-2"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={`h-1.5 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export default async function KycReviewDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id }    = await params
  const supabase  = await createClient()

  const { data: submission, error } = await supabase
    .from('kyc_submissions')
    .select(`
      id, status, submitted_at, reviewed_at, doc_type, country_of_issue,
      extracted_name, extracted_dob, extracted_address,
      face_match_score, liveness_score,
      doc_front_url, doc_back_url, selfie_url,
      rejection_reason, notes, user_id,
      users!inner (
        id, email, kyc_status, created_at,
        profiles ( display_name, username, avatar_url )
      )
    `)
    .eq('id', id)
    .single()

  if (error || !submission) notFound()

  const user = submission.users as unknown as KycUser

  const faceScore     = submission.face_match_score  != null ? Number(submission.face_match_score)  : null
  const livenessScore = submission.liveness_score    != null ? Number(submission.liveness_score)    : null

  const s = submission as any

  return (
    <div className="space-y-6 max-w-5xl">

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb">
        <Link
          href="/kyc/reviews"
          className="text-gray-500 hover:text-gray-300 text-sm transition-colors inline-flex items-center gap-1"
        >
          ← Back to KYC Queue
        </Link>
      </nav>

      {/* Page header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">KYC Review</h1>
          <p className="text-gray-500 text-xs font-mono mt-1">{submission.id}</p>
        </div>
        <span className={`text-xs px-3 py-1.5 rounded-full font-semibold ${STATUS_BADGE[submission.status] ?? STATUS_BADGE.pending}`}>
          {submission.status.replace('_', ' ').toUpperCase()}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Left column: all data ─────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-5">

          {/* Applicant */}
          <section aria-labelledby="applicant-heading" className="glass-card p-5 space-y-4">
            <h2 id="applicant-heading" className="text-sm font-semibold text-white">Applicant</h2>

            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-full bg-gray-800 flex items-center justify-center text-gray-400 font-semibold text-sm shrink-0"
                aria-hidden="true"
              >
                {user.profiles?.display_name?.[0]?.toUpperCase() ?? '?'}
              </div>
              <div>
                <p className="text-white font-medium text-sm">{user.profiles?.display_name ?? '—'}</p>
                <p className="text-gray-400 text-xs">@{user.profiles?.username ?? '—'}</p>
                <p className="text-gray-500 text-xs">{user.email}</p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
              <div>
                <dt className="text-gray-500">User ID</dt>
                <dd className="text-gray-200 font-mono mt-0.5">{user.id.slice(0, 8)}…</dd>
              </div>
              <div>
                <dt className="text-gray-500">Current KYC status</dt>
                <dd className="text-gray-200 mt-0.5 capitalize">{user.kyc_status ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Account created</dt>
                <dd className="text-gray-200 mt-0.5">{new Date(user.created_at).toLocaleDateString()}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Submitted</dt>
                <dd className="text-gray-200 mt-0.5">{new Date(submission.submitted_at).toLocaleString()}</dd>
              </div>
              {submission.reviewed_at && (
                <div>
                  <dt className="text-gray-500">Reviewed</dt>
                  <dd className="text-gray-200 mt-0.5">{new Date(submission.reviewed_at).toLocaleString()}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Document details */}
          <section aria-labelledby="document-heading" className="glass-card p-5 space-y-4">
            <h2 id="document-heading" className="text-sm font-semibold text-white">Document Details</h2>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
              <div>
                <dt className="text-gray-500">Document type</dt>
                <dd className="text-gray-200 mt-0.5">{submission.doc_type ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Country of issue</dt>
                <dd className="text-gray-200 mt-0.5">{submission.country_of_issue ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Extracted name</dt>
                <dd className="text-white font-medium mt-0.5">{submission.extracted_name ?? '—'}</dd>
              </div>
              {s.extracted_dob && (
                <div>
                  <dt className="text-gray-500">Date of birth</dt>
                  <dd className="text-gray-200 mt-0.5">{s.extracted_dob}</dd>
                </div>
              )}
              {s.extracted_address && (
                <div className="col-span-2">
                  <dt className="text-gray-500">Address</dt>
                  <dd className="text-gray-200 mt-0.5">{s.extracted_address}</dd>
                </div>
              )}
              {submission.rejection_reason && (
                <div className="col-span-2">
                  <dt className="text-gray-500">Rejection reason</dt>
                  <dd className="text-red-300 mt-0.5">{submission.rejection_reason}</dd>
                </div>
              )}
              {submission.notes && (
                <div className="col-span-2">
                  <dt className="text-gray-500">Notes</dt>
                  <dd className="text-gray-300 mt-0.5">{submission.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* AI scores */}
          <section aria-labelledby="scores-heading" className="glass-card p-5 space-y-4">
            <h2 id="scores-heading" className="text-sm font-semibold text-white">AI Verification Scores</h2>

            <div className="grid grid-cols-2 gap-6">
              {/* Face match */}
              <div>
                <p className="text-xs text-gray-500 mb-1">Face Match</p>
                <p className={`text-3xl font-bold tabular-nums ${scoreColor(faceScore)}`}>
                  {faceScore !== null ? `${Math.round(faceScore * 100)}%` : '—'}
                </p>
                <ScoreBar score={faceScore} />
                <p className="text-xs text-gray-600 mt-1">Required: ≥80%</p>
              </div>

              {/* Liveness */}
              <div>
                <p className="text-xs text-gray-500 mb-1">Liveness</p>
                <p className={`text-3xl font-bold tabular-nums ${scoreColor(livenessScore)}`}>
                  {livenessScore !== null ? `${Math.round(livenessScore * 100)}%` : '—'}
                </p>
                <ScoreBar score={livenessScore} />
                <p className="text-xs text-gray-600 mt-1">Required: ≥80%</p>
              </div>
            </div>

            {/* Combined verdict */}
            {faceScore !== null && livenessScore !== null && (
              <div className={`mt-2 text-xs px-3 py-2 rounded-lg ${
                faceScore >= 0.8 && livenessScore >= 0.8
                  ? 'bg-green-900/30 text-green-400 border border-green-900'
                  : 'bg-red-900/30 text-red-400 border border-red-900'
              }`}>
                {faceScore >= 0.8 && livenessScore >= 0.8
                  ? '✓ Both scores pass the required threshold'
                  : '✗ One or more scores are below the required threshold — manual review needed'}
              </div>
            )}
          </section>

          {/* Documents / images */}
          {(s.doc_front_url || s.doc_back_url || s.selfie_url) && (
            <section aria-labelledby="images-heading" className="glass-card p-5 space-y-4">
              <h2 id="images-heading" className="text-sm font-semibold text-white">Document Images</h2>
              <div className="grid grid-cols-3 gap-3">
                {s.doc_front_url && (
                  <div>
                    <p className="text-xs text-gray-500 mb-1.5">Front</p>
                    <a
                      href={s.doc_front_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open document front in new tab"
                      className="block rounded-lg overflow-hidden border border-gray-700 hover:border-gray-500 transition-colors"
                    >
                      <img
                        src={s.doc_front_url}
                        alt="Identity document — front"
                        className="w-full h-28 object-cover"
                      />
                    </a>
                  </div>
                )}
                {s.doc_back_url && (
                  <div>
                    <p className="text-xs text-gray-500 mb-1.5">Back</p>
                    <a
                      href={s.doc_back_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open document back in new tab"
                      className="block rounded-lg overflow-hidden border border-gray-700 hover:border-gray-500 transition-colors"
                    >
                      <img
                        src={s.doc_back_url}
                        alt="Identity document — back"
                        className="w-full h-28 object-cover"
                      />
                    </a>
                  </div>
                )}
                {s.selfie_url && (
                  <div>
                    <p className="text-xs text-gray-500 mb-1.5">Selfie</p>
                    <a
                      href={s.selfie_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open selfie in new tab"
                      className="block rounded-lg overflow-hidden border border-gray-700 hover:border-gray-500 transition-colors"
                    >
                      <img
                        src={s.selfie_url}
                        alt="Applicant selfie"
                        className="w-full h-28 object-cover"
                      />
                    </a>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* ── Right column: action panel ───────────────────────────── */}
        <div>
          <KycActionForm
            submissionId={submission.id}
            userId={user.id}
            currentStatus={submission.status}
          />
        </div>
      </div>
    </div>
  )
}
