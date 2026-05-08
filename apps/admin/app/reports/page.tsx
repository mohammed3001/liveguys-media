import { createClient } from '@/lib/supabase/server'
import { FlagIcon, CheckCircleIcon, XCircleIcon, ClockIcon } from 'lucide-react'
import { ReportActionForm } from './report-action-form'

interface ReportRow {
  id: string
  target_type: 'user' | 'post' | 'comment' | 'stream'
  target_id: string
  reason: string
  status: 'pending' | 'reviewed' | 'actioned' | 'dismissed'
  created_at: string
  reporter_id: string
  users: { profiles: { display_name: string; username: string } | null } | null
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending:   { label: 'Pending',   cls: 'bg-yellow-900/50 text-yellow-400' },
  reviewed:  { label: 'Reviewed',  cls: 'bg-blue-900/50 text-blue-400' },
  actioned:  { label: 'Actioned',  cls: 'bg-red-900/50 text-red-400' },
  dismissed: { label: 'Dismissed', cls: 'bg-gray-800 text-gray-500' },
}

const TARGET_BADGE: Record<string, string> = {
  user:    'bg-purple-900/50 text-purple-400',
  post:    'bg-indigo-900/50 text-indigo-400',
  comment: 'bg-blue-900/50 text-blue-400',
  stream:  'bg-green-900/50 text-green-400',
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; target_type?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 30
  const offset = (page - 1) * limit

  const supabase = await createClient()

  const [
    { count: totalReports },
    { count: pendingReports },
    { count: actionedReports },
    { count: dismissedReports },
  ] = await Promise.all([
    supabase.from('reports').select('*', { count: 'exact', head: true }),
    supabase.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'actioned'),
    supabase.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'dismissed'),
  ])

  let query = supabase
    .from('reports')
    .select(
      `id, target_type, target_id, reason, status, created_at, reporter_id,
       reporter_id, users!reporter_id(profiles(display_name, username))`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.status)      query = query.eq('status', params.status)
  if (params.target_type) query = query.eq('target_type', params.target_type)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as ReportRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Reports</h1>
        <p className="text-gray-400 mt-1 text-sm">Review user-submitted reports and take moderation action</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Reports',     value: (totalReports    ?? 0).toLocaleString(), icon: <FlagIcon className="w-5 h-5 text-gray-400" />,   cls: '' },
          { label: 'Pending',           value: (pendingReports  ?? 0).toLocaleString(), icon: <ClockIcon className="w-5 h-5 text-yellow-400" />, cls: (pendingReports ?? 0) > 0 ? 'border-yellow-800/50' : '' },
          { label: 'Actioned',          value: (actionedReports ?? 0).toLocaleString(), icon: <CheckCircleIcon className="w-5 h-5 text-red-400" />, cls: '' },
          { label: 'Dismissed',         value: (dismissedReports ?? 0).toLocaleString(), icon: <XCircleIcon className="w-5 h-5 text-gray-500" />, cls: '' },
        ].map(s => (
          <div key={s.label} className={`glass-card ${s.cls} p-4 flex items-center gap-4`}>
            <div className="p-2 bg-gray-800 rounded-lg">{s.icon}</div>
            <div>
              <p className="text-xs text-gray-400">{s.label}</p>
              <p className="text-xl font-bold text-white">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <form className="flex flex-wrap gap-3">
        <select name="status" defaultValue={params.status ?? ''}
          className="input-glass">
          <option value="">All statuses</option>
          {['pending', 'reviewed', 'actioned', 'dismissed'].map(s => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <select name="target_type" defaultValue={params.target_type ?? ''}
          className="input-glass">
          <option value="">All target types</option>
          {['user', 'post', 'comment', 'stream'].map(t => (
            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/reports" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Reporter</th>
              <th className="text-left px-5 py-3">Target</th>
              <th className="text-left px-5 py-3">Target ID</th>
              <th className="text-left px-5 py-3">Reason</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Reported</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(report => {
              const badge = STATUS_BADGE[report.status] ?? STATUS_BADGE.pending
              return (
                <tr key={report.id}>
                  <td className="px-5 py-3">
                    <div className="text-white text-xs font-medium">{report.users?.profiles?.display_name ?? '—'}</div>
                    <div className="text-gray-500 text-[10px]">@{report.users?.profiles?.username ?? '—'}</div>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TARGET_BADGE[report.target_type] ?? 'bg-gray-800 text-gray-400'}`}>
                      {report.target_type}
                    </span>
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs font-mono">
                    {report.target_id.slice(0, 8)}…
                  </td>

                  <td className="px-5 py-3 max-w-xs">
                    <p className="text-gray-300 text-xs truncate">
                      {report.reason.length > 80 ? report.reason.slice(0, 80) + '…' : report.reason}
                    </p>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(report.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <ReportActionForm reportId={report.id} currentStatus={report.status} />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-gray-500">No reports found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} reports)</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Previous
              </a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
