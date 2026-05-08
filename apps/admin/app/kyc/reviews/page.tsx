import { createClient } from '@/lib/supabase/server'

export default async function KycReviewsPage() {
  const supabase = await createClient()

  const { data: submissions } = await supabase
    .from('kyc_submissions')
    .select(`
      id, status, submitted_at, doc_type, country_of_issue,
      extracted_name, face_match_score, liveness_score,
      users!inner(email),
      reviewer:reviewer_id(email)
    `)
    .eq('status', 'manual_review')
    .order('submitted_at', { ascending: true })

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-white">KYC Reviews</h1>
        <span className="text-sm text-gray-400">
          {submissions?.length ?? 0} pending review
        </span>
      </div>

      {!submissions?.length && (
        <div className="glass-card p-12 text-center text-gray-500">
          No submissions pending manual review
        </div>
      )}

      <div className="space-y-3">
        {submissions?.map(sub => {
          const user = sub.users as unknown as { email: string }
          const waitingHours = Math.floor(
            (Date.now() - new Date(sub.submitted_at).getTime()) / 3_600_000
          )
          return (
            <div key={sub.id} className="glass-card p-4 flex items-center justify-between">
              <div>
                <p className="font-medium text-white">{user?.email}</p>
                <p className="text-sm text-gray-400 mt-0.5">
                  {sub.doc_type} · {sub.country_of_issue} · {sub.extracted_name}
                </p>
                <div className="flex gap-4 mt-1 text-xs text-gray-500">
                  <span>Face match: {sub.face_match_score ? `${(Number(sub.face_match_score) * 100).toFixed(0)}%` : '—'}</span>
                  <span>Liveness: {sub.liveness_score ? `${(Number(sub.liveness_score) * 100).toFixed(0)}%` : '—'}</span>
                  <span className={waitingHours > 12 ? 'text-red-400' : 'text-gray-500'}>
                    Waiting {waitingHours}h
                  </span>
                </div>
              </div>
              <a
                href={`/kyc/reviews/${sub.id}`}
                className="bg-blue-600 hover:bg-blue-500 text-white text-sm px-4 py-2 rounded-lg transition-colors"
              >
                Review
              </a>
            </div>
          )
        })}
      </div>
    </div>
  )
}
