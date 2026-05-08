'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface Props {
  configKey:    string
  initialValue: unknown
  isSecret:     boolean
}

export function ConfigValueEditor({ configKey, initialValue, isSecret }: Props) {
  const [editing,    setEditing]    = useState(false)
  const [inputValue, setInputValue] = useState(JSON.stringify(initialValue))
  const [loading,    setLoading]    = useState(false)
  const [toast,      setToast]      = useState<string | null>(null)
  const [error,      setError]      = useState<string | null>(null)

  if (isSecret) return null

  async function save() {
    let parsed: unknown
    try {
      parsed = JSON.parse(inputValue)
    } catch {
      setError('Invalid value — must be valid JSON (use quotes for strings)')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session) { setError('Not authenticated'); return }

      const res = await fetch(`${API}/api/admin/config/app-config/${encodeURIComponent(configKey)}`, {
        method:  'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ value: parsed }),
      })

      const json = await res.json() as { error?: { message: string } }

      if (!res.ok) {
        setError(json.error?.message ?? 'Update failed')
        return
      }

      setEditing(false)
      setToast('Saved')
      setTimeout(() => setToast(null), 2500)
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        {toast && (
          <span className="text-xs text-green-400" role="status" aria-live="polite">
            {toast}
          </span>
        )}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-gray-600 hover:text-indigo-400 text-xs transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
          aria-label={`Edit ${configKey}`}
        >
          Edit
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <input
        type="text"
        value={inputValue}
        onChange={e => { setInputValue(e.target.value); setError(null) }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); save() }
          if (e.key === 'Escape') { setEditing(false); setInputValue(JSON.stringify(initialValue)); setError(null) }
        }}
        aria-label={`Edit value for ${configKey}`}
        aria-describedby={error ? `${configKey}-edit-error` : undefined}
        autoFocus
        className="bg-gray-800 border border-indigo-700 text-indigo-300 font-mono text-xs rounded px-2 py-1 w-40 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      {error && (
        <span id={`${configKey}-edit-error`} role="alert" className="text-xs text-red-400">
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={save}
        disabled={loading}
        className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors"
        aria-busy={loading}
      >
        {loading ? '…' : 'Save'}
      </button>
      <button
        type="button"
        onClick={() => { setEditing(false); setInputValue(JSON.stringify(initialValue)); setError(null) }}
        className="text-xs text-gray-600 hover:text-gray-400 transition-colors"
        aria-label="Cancel edit"
      >
        ✕
      </button>
    </div>
  )
}
