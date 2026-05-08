'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Props {
  commentId: string
  isDeleted: boolean
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

export function CommentActionForm({ commentId, isDeleted }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<'delete' | 'restore' | null>(null)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!action) return
    if (reason.trim().length < 10) { setError('Reason must be at least 10 characters.'); return }
    setLoading(true); setError('')
    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session?.access_token) { setError('Not authenticated'); setLoading(false); return }

      const res = await fetch(`${API}/api/admin/comments/${commentId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const json = await res.json()
      if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

      setOpen(false); setAction(null); setReason('')
      router.refresh()
    } catch { setError('Network error') }
    finally { setLoading(false) }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="text-gray-500 hover:text-white text-xs transition-colors px-1"
        aria-label="Comment actions"
      >
        ⋯
      </button>

      {open && (
        <div className="absolute right-0 top-6 z-20 glass-card rounded-lg shadow-xl w-40 py-1">
          {!isDeleted && (
            <button
              onClick={() => { setAction('delete'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-gray-700 transition-colors"
            >
              Delete comment
            </button>
          )}
          {isDeleted && (
            <button
              onClick={() => { setAction('restore'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-green-400 hover:bg-gray-700 transition-colors"
            >
              Restore comment
            </button>
          )}
          <button
            onClick={() => setOpen(false)}
            className="w-full text-left px-4 py-2 text-xs text-gray-500 hover:bg-gray-700 transition-colors border-t border-gray-700 mt-1"
          >
            Cancel
          </button>
        </div>
      )}

      {action && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
          onClick={e => { if (e.target === e.currentTarget) { setAction(null); setReason('') } }}
        >
          <div className="glass rounded-xl p-6 w-full max-w-sm space-y-4">
            <h3 className="text-white font-semibold">
              {action === 'delete' ? 'Delete Comment' : 'Restore Comment'}
            </h3>
            <p className="text-gray-400 text-xs">
              {action === 'delete'
                ? 'Comment will be soft-deleted (hidden from all users).'
                : 'Comment will be restored and visible again.'}
            </p>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="Reason (min 10 chars)…"
              rows={3}
              className="w-full input-glass resize-none"
            />
            {error && <p className="text-red-400 text-xs">{error}</p>}
            <div className="flex gap-2">
              <button
                onClick={submit}
                disabled={loading}
                className={`flex-1 text-sm py-2 rounded-lg font-medium transition-colors disabled:opacity-50 ${
                  action === 'delete'
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-green-600 hover:bg-green-500 text-white'
                }`}
              >
                {loading ? 'Processing…' : 'Confirm'}
              </button>
              <button
                onClick={() => { setAction(null); setReason(''); setError('') }}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm py-2 rounded-lg transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
