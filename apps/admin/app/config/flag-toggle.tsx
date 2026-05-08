'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface Props {
  flagKey:        string
  initialEnabled: boolean
}

export function FlagToggle({ flagKey, initialEnabled }: Props) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [loading, setLoading] = useState(false)
  const [toast,   setToast]   = useState<string | null>(null)
  const [error,   setError]   = useState<string | null>(null)

  async function toggle() {
    const next = !enabled
    setEnabled(next) // optimistic
    setLoading(true)
    setError(null)
    setToast(null)

    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session) {
        setEnabled(!next) // rollback
        setError('Not authenticated')
        return
      }

      const res = await fetch(`${API}/api/admin/config/${encodeURIComponent(flagKey)}`, {
        method:  'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ is_enabled: next }),
      })

      const json = await res.json() as { error?: { message: string } }

      if (!res.ok) {
        setEnabled(!next) // rollback
        setError(json.error?.message ?? 'Update failed')
        return
      }

      setToast(next ? 'Enabled' : 'Disabled')
      setTimeout(() => setToast(null), 2500)
    } catch {
      setEnabled(!next) // rollback
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={loading}
        role="switch"
        aria-checked={enabled}
        aria-label={`Toggle ${flagKey}`}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-gray-900 disabled:opacity-50 ${
          enabled ? 'bg-indigo-600' : 'bg-gray-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
            enabled ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>

      {loading && (
        <span className="text-xs text-gray-500 animate-pulse">Saving…</span>
      )}
      {!loading && toast && (
        <span className="text-xs text-green-400" role="status" aria-live="polite">
          {toast}
        </span>
      )}
      {!loading && error && (
        <span className="text-xs text-red-400" role="alert" aria-live="assertive">
          {error}
        </span>
      )}
    </div>
  )
}
