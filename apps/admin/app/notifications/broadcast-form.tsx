'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { SendIcon } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

const SEGMENTS = [
  { value: 'all',      label: 'All users' },
  { value: 'creators', label: 'Creators only' },
  { value: 'viewers',  label: 'Viewers only' },
  { value: 'active',   label: 'Active in last 30 days' },
]

export function BroadcastForm() {
  const [segment,     setSegment]     = useState('all')
  const [title,       setTitle]       = useState('')
  const [body,        setBody]        = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [loading,     setLoading]     = useState(false)
  const [error,       setError]       = useState('')
  const [success,     setSuccess]     = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !body.trim()) { setError('Title and body are required.'); return }
    setLoading(true); setError(''); setSuccess('')

    const { data: { session } } = await createClient().auth.getSession()
    if (!session?.access_token) { setError('Not authenticated'); setLoading(false); return }

    const payload: Record<string, string> = { segment, title: title.trim(), body: body.trim() }
    if (scheduledAt) payload.scheduledAt = new Date(scheduledAt).toISOString()

    const res  = await fetch(`${API}/api/admin/notifications/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

    setSuccess(`Broadcast enqueued for segment "${segment}". Queued: ${json.data?.queued ?? '—'}`)
    setTitle(''); setBody(''); setScheduledAt(''); setLoading(false)
  }

  return (
    <div className="glass-card p-6">
      <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
        <SendIcon className="w-4 h-4 text-indigo-400" />
        Send Broadcast Notification
      </h2>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-gray-400 text-xs mb-1 block">Segment</label>
            <select value={segment} onChange={e => setSegment(e.target.value)}
              className="w-full input-glass">
              {SEGMENTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-gray-400 text-xs mb-1 block">Schedule for (optional)</label>
            <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)}
              className="w-full input-glass" />
          </div>
        </div>
        <div>
          <label className="text-gray-400 text-xs mb-1 block">Title <span className="text-gray-600">(max 200 chars)</span></label>
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required
            placeholder="Notification title…"
            className="w-full input-glass" />
        </div>
        <div>
          <label className="text-gray-400 text-xs mb-1 block">Body <span className="text-gray-600">(max 500 chars)</span></label>
          <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={500} required rows={3}
            placeholder="Notification body…"
            className="w-full input-glass resize-none" />
          <p className="text-gray-700 text-[10px] mt-0.5 text-right">{body.length}/500</p>
        </div>
        {error   && <p className="text-red-400 text-xs">{error}</p>}
        {success && <p className="text-green-400 text-xs">{success}</p>}
        <button type="submit" disabled={loading}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-5 py-2 rounded-lg transition-colors disabled:opacity-50">
          <SendIcon className="w-4 h-4" />
          {loading ? 'Sending…' : 'Send broadcast'}
        </button>
      </form>
    </div>
  )
}
