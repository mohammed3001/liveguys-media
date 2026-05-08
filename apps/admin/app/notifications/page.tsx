import { createClient } from '@/lib/supabase/server'
import { BellIcon, SendIcon, CheckCircleIcon, XCircleIcon, ClockIcon } from 'lucide-react'
import { BroadcastForm } from './broadcast-form'

interface QueueRow {
  id: string
  type: string
  title: string
  body: string
  status: 'pending' | 'sent' | 'failed' | 'skipped'
  scheduled_at: string
  sent_at: string | null
  error_message: string | null
  created_at: string
}

interface TemplateRow {
  id: string
  key: string
  title_template: string
  body_template: string
}

const STATUS_BADGE: Record<string, { cls: string; icon: React.ReactNode }> = {
  pending: { cls: 'bg-yellow-900/50 text-yellow-400', icon: <ClockIcon className="w-3 h-3" /> },
  sent:    { cls: 'bg-green-900/50 text-green-400',   icon: <CheckCircleIcon className="w-3 h-3" /> },
  failed:  { cls: 'bg-red-900/50 text-red-400',       icon: <XCircleIcon className="w-3 h-3" /> },
  skipped: { cls: 'bg-gray-800 text-gray-500',         icon: <XCircleIcon className="w-3 h-3" /> },
}

export default async function NotificationsPage() {
  const supabase = await createClient()

  const [
    { count: totalQueued },
    { count: pendingCount },
    { count: sentCount },
    { count: failedCount },
    { data: recentQueue },
    { data: templates },
  ] = await Promise.all([
    supabase.from('notification_queue').select('*', { count: 'exact', head: true }),
    supabase.from('notification_queue').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('notification_queue').select('*', { count: 'exact', head: true }).eq('status', 'sent'),
    supabase.from('notification_queue').select('*', { count: 'exact', head: true }).eq('status', 'failed'),
    supabase.from('notification_queue')
      .select('id, type, title, body, status, scheduled_at, sent_at, error_message, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase.from('notification_templates')
      .select('id, key, title_template, body_template')
      .order('key'),
  ])

  const queueRows    = (recentQueue ?? []) as QueueRow[]
  const templateRows = (templates  ?? []) as TemplateRow[]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Notifications</h1>
        <p className="text-gray-400 mt-1 text-sm">Send broadcast push notifications and manage delivery queue</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Queued', value: (totalQueued  ?? 0).toLocaleString(), icon: <BellIcon className="w-5 h-5 text-indigo-400" /> },
          { label: 'Pending',      value: (pendingCount ?? 0).toLocaleString(), icon: <ClockIcon className="w-5 h-5 text-yellow-400" /> },
          { label: 'Sent',         value: (sentCount    ?? 0).toLocaleString(), icon: <CheckCircleIcon className="w-5 h-5 text-green-400" /> },
          { label: 'Failed',       value: (failedCount  ?? 0).toLocaleString(), icon: <XCircleIcon className="w-5 h-5 text-red-400" />, cls: (failedCount ?? 0) > 0 ? 'border-red-900/40' : '' },
        ].map(s => (
          <div key={s.label} className={`glass-card ${'cls' in s ? s.cls : ''} p-4 flex items-center gap-4`}>
            <div className="p-2 bg-gray-800 rounded-lg">{s.icon}</div>
            <div>
              <p className="text-xs text-gray-400">{s.label}</p>
              <p className="text-xl font-bold text-white">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Broadcast form */}
      <BroadcastForm />

      {/* Notification templates */}
      <div className="glass-card p-5">
        <h2 className="text-white font-semibold mb-3 text-sm">Notification Templates</h2>
        <div className="space-y-2">
          {templateRows.map(t => (
            <div key={t.id} className="flex items-start gap-4 py-2 border-b border-gray-800 last:border-0">
              <span className="text-gray-500 text-xs font-mono w-36 shrink-0 pt-0.5">{t.key}</span>
              <div>
                <p className="text-gray-300 text-xs font-medium">{t.title_template}</p>
                <p className="text-gray-500 text-xs mt-0.5">{t.body_template}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent queue */}
      <div className="glass-card overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-800">
          <h2 className="text-white font-semibold text-sm">Recent Queue (last 20)</h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-400 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Type</th>
              <th className="text-left px-5 py-3">Title</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Scheduled</th>
              <th className="text-left px-5 py-3">Sent</th>
            </tr>
          </thead>
          <tbody>
            {queueRows.map(row => {
              const badge = STATUS_BADGE[row.status] ?? STATUS_BADGE.skipped
              return (
                <tr key={row.id}>
                  <td className="px-5 py-3 text-gray-400 text-xs font-mono">{row.type}</td>
                  <td className="px-5 py-3 text-gray-300 text-xs max-w-xs truncate">{row.title}</td>
                  <td className="px-5 py-3">
                    <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium w-fit ${badge.cls}`}>
                      {badge.icon}{row.status}
                    </span>
                    {row.error_message && <p className="text-red-400 text-[10px] mt-0.5">{row.error_message.slice(0,60)}</p>}
                  </td>
                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(row.scheduled_at).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {row.sent_at ? new Date(row.sent_at).toLocaleString() : '—'}
                  </td>
                </tr>
              )
            })}
            {queueRows.length === 0 && (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-500">No notifications queued.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
