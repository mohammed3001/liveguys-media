'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Props {
  postId: string
  currentStatus: string
  isDeleted: boolean
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

export function PostActionForm({ postId, currentStatus, isDeleted }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<'hide' | 'restore' | 'delete' | null>(null)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!action) return
    if (reason.trim().length < 10) {
      setError('Reason must be at least 10 characters.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) { setError('Not authenticated'); setLoading(false); return }

      const res = await fetch(`${API}/api/admin/posts/${postId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: reason.trim() }),
      })
      const json = await res.json()
      if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

      setOpen(false)
      setReason('')
      setAction(null)
      router.refresh()
    } catch (e) {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  const canHide    = currentStatus !== 'rejected' && !isDeleted
  const canRestore = (currentStatus === 'rejected' || isDeleted)
  const canDelete  = !isDeleted

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="text-gray-500 hover:text-white text-xs transition-colors px-1"
        aria-label="Post actions"
      >
        ⋯
      </button>

      {open && (
        <div className="absolute right-0 top-6 z-20 glass-card rounded-lg shadow-xl w-44 py-1">
          {canHide && (
            <button
              onClick={() => { setAction('hide'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-yellow-400 hover:bg-gray-700 transition-colors"
            >
              Hide post
            </button>
          )}
          {canRestore && (
            <button
              onClick={() => { setAction('restore'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-green-400 hover:bg-gray-700 transition-colors"
            >
              Restore post
            </button>
          )}
          {canDelete && (
            <button
              onClick={() => { setAction('delete'); setOpen(false) }}
              className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-gray-700 transition-colors"
            >
              Delete post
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
            <h3 className="text-white font-semibold capitalize">
              {action === 'hide' ? 'Hide Post' : action === 'restore' ? 'Restore Post' : 'Delete Post'}
            </h3>
            <p className="text-gray-400 text-xs">
              {action === 'hide'
                ? 'Post will be hidden from the feed (moderation_status → rejected).'
                : action === 'restore'
                ? 'Post will be made visible again (moderation_status → approved).'
                : 'Post will be soft-deleted and no longer visible anywhere.'}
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
                className={`flex-1 text-sm py-2 rounded-lg font-medium transition-colors ${
                  action === 'delete'
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : action === 'restore'
                    ? 'bg-green-600 hover:bg-green-500 text-white'
                    : 'bg-yellow-600 hover:bg-yellow-500 text-white'
                } disabled:opacity-50`}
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
