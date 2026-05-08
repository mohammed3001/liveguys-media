'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Props {
  userId:            string
  action:            string
  label:             string
  buttonClass:       string
  reasonPlaceholder: string
}

export function AdminActionForm({ userId, action, label, buttonClass, reasonPlaceholder }: Props) {
  const router = useRouter()
  const [expanded,  setExpanded]  = useState(false)
  const [reason,    setReason]    = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error,     setError]     = useState<string | null>(null)
  const [success,   setSuccess]   = useState(false)

  const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (reason.trim().length < 10) {
      setError('Reason must be at least 10 characters')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setError('Not authenticated'); return }

      const res = await fetch(`${API}/api/admin/users/${userId}/${action}`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ reason: reason.trim() }),
      })

      const json = await res.json() as { error?: { message: string } }

      if (!res.ok) {
        setError(json.error?.message ?? 'Action failed')
        return
      }

      setSuccess(true)
      setExpanded(false)
      setReason('')
      // Refresh server component data
      router.refresh()
    } catch {
      setError('Network error — please try again')
    } finally {
      setIsLoading(false)
    }
  }

  if (success) {
    return (
      <div className="flex items-center gap-2 text-green-400 text-xs py-2">
        <span>✓</span>
        <span>{label} — done</span>
      </div>
    )
  }

  return (
    <div>
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className={`w-full text-left text-xs font-medium px-3 py-2.5 rounded-lg border transition-colors ${buttonClass}`}
        >
          {label}
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <div className="text-xs font-medium text-gray-300 mb-1">{label}</div>
          <textarea
            value={reason}
            onChange={e => { setReason(e.target.value); setError(null) }}
            placeholder={reasonPlaceholder}
            rows={3}
            minLength={10}
            required
            className="w-full input-glass text-white text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-red-500 resize-none placeholder-gray-600"
          />
          {reason.length > 0 && reason.trim().length < 10 && (
            <p className="text-xs text-gray-500">{10 - reason.trim().length} more characters required</p>
          )}
          {error && (
            <p className="text-xs text-red-400">{error}</p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isLoading || reason.trim().length < 10}
              className={`flex-1 text-xs font-semibold px-3 py-2 rounded-lg border transition-colors disabled:opacity-40 ${buttonClass}`}
            >
              {isLoading ? 'Processing…' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={() => { setExpanded(false); setReason(''); setError(null) }}
              className="text-xs text-gray-500 hover:text-gray-300 px-3 py-2 rounded-lg border border-gray-700 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
