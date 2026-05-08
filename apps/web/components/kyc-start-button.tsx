'use client'

import { useState } from 'react'

export function KycStartButton({ apiUrl }: { apiUrl: string }) {
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  async function handleStart() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${apiUrl}/api/kyc/start`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { message?: string } }
        throw new Error(body.error?.message ?? `Server error ${res.status}`)
      }
      const data = await res.json() as { data?: { sessionUrl?: string } }
      const url  = data.data?.sessionUrl
      if (!url) throw new Error('No session URL returned from server')
      window.location.href = url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleStart}
        disabled={loading}
        className="w-full bg-red-600 hover:bg-red-500 disabled:bg-red-900 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3 text-sm transition-colors flex items-center justify-center gap-2"
      >
        {loading ? (
          <>
            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Starting verification…
          </>
        ) : (
          'Start identity verification'
        )}
      </button>
      {error && (
        <p className="text-red-400 text-xs text-center" role="alert">{error}</p>
      )}
    </div>
  )
}
