'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface Props {
  submissionId: string
  userId:       string
  currentStatus: string
}

type KycDecision = 'approved' | 'rejected' | 'none'

const DECISION_LABELS: Record<KycDecision, string> = {
  approved: 'APPROVE',
  rejected: 'REJECT',
  none:     'RESET TO NONE',
}

export function KycActionForm({ userId, currentStatus }: Props) {
  const router  = useRouter()
  const [decision, setDecision] = useState<KycDecision | null>(null)
  const [reason,   setReason]   = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const [done,     setDone]     = useState(false)

  const isAlreadyActioned = currentStatus === 'approved' || currentStatus === 'rejected'

  async function submit() {
    if (!decision) return
    if (reason.trim().length < 10) {
      setError('Reason must be at least 10 characters')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session) { setError('Not authenticated'); setLoading(false); return }

      const res = await fetch(`${API}/api/admin/users/${userId}/kyc-override`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ status: decision, reason: reason.trim() }),
      })

      const json = await res.json() as { error?: { message: string } }

      if (!res.ok) {
        setError(json.error?.message ?? 'Action failed')
        setLoading(false)
        return
      }

      setDone(true)
      router.push('/kyc/reviews')
      router.refresh()
    } catch {
      setError('Network error — please try again')
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="bg-green-900/20 border border-green-800 rounded-xl p-5 text-center">
        <p className="text-green-400 font-semibold text-sm">Decision recorded</p>
        <p className="text-gray-400 text-xs mt-1">Redirecting to queue…</p>
      </div>
    )
  }

  return (
    <div className="glass-card p-5 space-y-4 sticky top-4">
      <h2 className="text-sm font-semibold text-white">Admin Decision</h2>

      {isAlreadyActioned ? (
        <p className="text-xs text-gray-400">
          This submission was previously{' '}
          <span className={currentStatus === 'approved' ? 'text-green-400' : 'text-red-400'}>
            {currentStatus}
          </span>.
          You can still override it below.
        </p>
      ) : (
        <p className="text-xs text-gray-500">
          Select a decision and provide a reason. The applicant&apos;s KYC status will update immediately.
        </p>
      )}

      {!decision ? (
        <div className="space-y-2" role="group" aria-label="KYC decision options">
          <button
            type="button"
            onClick={() => setDecision('approved')}
            className="w-full text-sm font-medium px-4 py-3 rounded-lg bg-green-900/30 border border-green-800 text-green-400 hover:bg-green-900/50 transition-colors"
          >
            Approve KYC
          </button>
          <button
            type="button"
            onClick={() => setDecision('rejected')}
            className="w-full text-sm font-medium px-4 py-3 rounded-lg bg-red-900/30 border border-red-800 text-red-400 hover:bg-red-900/50 transition-colors"
          >
            Reject KYC
          </button>
          <button
            type="button"
            onClick={() => setDecision('none')}
            className="w-full text-sm font-medium px-4 py-3 rounded-lg input-glass text-gray-400 hover:bg-gray-700 transition-colors"
          >
            Reset (no KYC)
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
              decision === 'approved'
                ? 'bg-green-900/40 text-green-400 border border-green-800'
                : decision === 'rejected'
                ? 'bg-red-900/40 text-red-400 border border-red-800'
                : 'bg-gray-800 text-gray-400 border border-gray-700'
            }`}
          >
            Decision: {DECISION_LABELS[decision]}
          </div>

          <div>
            <label htmlFor="kyc-reason" className="block text-xs text-gray-400 mb-1.5">
              Reason <span className="text-red-400" aria-hidden="true">*</span>
            </label>
            <textarea
              id="kyc-reason"
              value={reason}
              onChange={e => { setReason(e.target.value); setError(null) }}
              placeholder="Provide a clear reason for this decision (min 10 chars)…"
              rows={4}
              minLength={10}
              required
              aria-required="true"
              aria-describedby={error ? 'kyc-reason-error' : reason.trim().length < 10 && reason.length > 0 ? 'kyc-reason-hint' : undefined}
              className="w-full input-glass text-white text-sm rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none placeholder-gray-600"
            />
            {reason.length > 0 && reason.trim().length < 10 && !error && (
              <p id="kyc-reason-hint" className="text-xs text-gray-500 mt-1">
                {10 - reason.trim().length} more characters needed
              </p>
            )}
          </div>

          {error && (
            <p id="kyc-reason-error" role="alert" className="text-xs text-red-400 bg-red-900/20 border border-red-900/50 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={loading || reason.trim().length < 10}
              aria-busy={loading}
              className={`flex-1 text-sm font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-40 ${
                decision === 'approved'
                  ? 'bg-green-600 hover:bg-green-500 text-white'
                  : decision === 'rejected'
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-gray-600 hover:bg-gray-500 text-white'
              }`}
            >
              {loading ? 'Processing…' : 'Confirm Decision'}
            </button>
            <button
              type="button"
              onClick={() => { setDecision(null); setReason(''); setError(null) }}
              className="text-sm text-gray-500 hover:text-gray-300 px-3 py-2.5 rounded-lg border border-gray-700 transition-colors"
            >
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
