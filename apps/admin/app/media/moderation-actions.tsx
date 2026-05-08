'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

export function ModerationActions({ assetId }: { assetId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState<'approve' | 'reject' | null>(null)
  const [error,   setError]   = useState<string | null>(null)
  const [done,    setDone]    = useState(false)

  async function act(action: 'approve' | 'reject') {
    setLoading(action)
    setError(null)

    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return

      const res = await fetch(`${API}/api/admin/media/${assetId}/moderate`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action }),
      })

      const json = await res.json() as { error?: { message: string } }
      if (!res.ok) { setError(json.error?.message ?? 'Action failed'); return }

      setDone(true)
      router.refresh()
    } catch {
      setError('Network error')
    } finally {
      setLoading(null)
    }
  }

  if (done) {
    return <p className="text-green-400 text-xs">✓ Done</p>
  }

  return (
    <div className="space-y-2">
      {error && <p className="text-red-400 text-xs">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={() => act('approve')}
          disabled={loading !== null}
          className="flex-1 bg-green-900 hover:bg-green-800 disabled:opacity-50 text-green-300 text-xs font-medium py-2 rounded-lg transition-colors"
        >
          {loading === 'approve' ? '…' : '✓ Approve'}
        </button>
        <button
          onClick={() => act('reject')}
          disabled={loading !== null}
          className="flex-1 bg-red-950 hover:bg-red-900 disabled:opacity-50 text-red-400 text-xs font-medium py-2 rounded-lg transition-colors"
        >
          {loading === 'reject' ? '…' : '✕ Reject'}
        </button>
      </div>
    </div>
  )
}
