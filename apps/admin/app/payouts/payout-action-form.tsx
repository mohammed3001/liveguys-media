'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Props {
  payoutId: string
  status: string
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

export function PayoutActionForm({ payoutId, status }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<'approve' | 'reject' | 'retry' | null>(null)
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const canApprove = status === 'pending'
  const canReject  = status === 'pending' || status === 'processing'
  const canRetry   = status === 'failed'

  if (!canApprove && !canReject && !canRetry) {
    return <span className="text-gray-700 text-xs">—</span>
  }

  async function submit() {
    if (!action) return
    if (action === 'reject' && notes.trim().length < 5) {
      setError('Reason is required for rejection.'); return
    }
    setLoading(true); setError('')
    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session?.access_token) { setError('Not authenticated'); setLoading(false); return }

      const endpoint = action === 'retry'
        ? `${API}/api/admin/payouts/${payoutId}/retry`
        : `${API}/api/admin/payouts/${payoutId}/${action}`

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(notes ? { notes } : {}),
      })
      const json = await res.json()
      if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

      setAction(null); setNotes(''); setOpen(false)
      router.refresh()
    } catch { setError('Network error') }
    finally { setLoading(false) }
  }

  return (
    <div className="relative">
      <button onClick={() => setOpen(v => !v)}
        className="text-gray-500 hover:text-white text-xs transition-colors px-1"
        aria-label="Payout actions">
        ⋯
      </button>

      {open && (
        <div className="absolute right-0 top-6 z-20 glass-card rounded-lg shadow-xl w-44 py-1">
          {canApprove && (
            <button onClick={() => { setAction('approve'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-green-400 hover:bg-gray-700 transition-colors">
              Approve payout
            </button>
          )}
          {canReject && (
            <button onClick={() => { setAction('reject'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-gray-700 transition-colors">
              Reject payout
            </button>
          )}
          {canRetry && (
            <button onClick={() => { setAction('retry'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-yellow-400 hover:bg-gray-700 transition-colors">
              Retry payout
            </button>
          )}
          <button onClick={() => setOpen(false)}
            className="w-full text-left px-4 py-2 text-xs text-gray-500 hover:bg-gray-700 transition-colors border-t border-gray-700 mt-1">
            Cancel
          </button>
        </div>
      )}

      {action && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
          onClick={e => { if (e.target === e.currentTarget) { setAction(null); setNotes('') } }}
        >
          <div className="glass rounded-xl p-6 w-full max-w-sm space-y-4">
            <h3 className="text-white font-semibold capitalize">
              {action === 'approve' ? 'Approve Payout' : action === 'reject' ? 'Reject Payout' : 'Retry Payout'}
            </h3>
            <p className="text-gray-400 text-xs">
              {action === 'approve'
                ? 'Payout will be marked approved and sent to the payment gateway.'
                : action === 'reject'
                ? 'Payout will be rejected and funds returned to creator wallet.'
                : 'Payout will be requeued for processing.'}
            </p>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder={action === 'reject' ? 'Rejection reason (required)…' : 'Notes (optional)…'}
              rows={3}
              className="w-full input-glass resize-none"
            />
            {error && <p className="text-red-400 text-xs">{error}</p>}
            <div className="flex gap-2">
              <button onClick={submit} disabled={loading}
                className={`flex-1 text-sm py-2 rounded-lg font-medium transition-colors disabled:opacity-50 ${
                  action === 'approve' ? 'bg-green-600 hover:bg-green-500 text-white'
                  : action === 'reject' ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-yellow-600 hover:bg-yellow-500 text-white'
                }`}>
                {loading ? 'Processing…' : 'Confirm'}
              </button>
              <button onClick={() => { setAction(null); setNotes(''); setError('') }}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm py-2 rounded-lg transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
