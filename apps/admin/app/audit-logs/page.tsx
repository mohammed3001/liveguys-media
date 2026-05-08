import { createClient } from '@/lib/supabase/server'
import { ShieldIcon } from 'lucide-react'

interface AuditRow {
  id: string
  admin_id: string | null
  action: string
  target_type: string | null
  target_id: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  ip_address: string | null
  created_at: string
  users: { profiles: { display_name: string; username: string } | null } | null
}

const ACTION_COLOR: Record<string, string> = {
  'user.frozen':          'text-red-400',
  'user.unfrozen':        'text-green-400',
  'user.banned':          'text-red-500',
  'post.hidden':          'text-yellow-400',
  'post.deleted':         'text-red-400',
  'post.restored':        'text-green-400',
  'payout.approved':      'text-green-400',
  'payout.rejected':      'text-red-400',
  'payout.retried':       'text-blue-400',
  'kyc.approved':         'text-green-400',
  'kyc.rejected':         'text-red-400',
  'config.updated':       'text-blue-400',
  'crisis_mode.activated':'text-orange-400',
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; target_type?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 50
  const offset = (page - 1) * limit

  const supabase = await createClient()

  let query = supabase
    .from('admin_audit_logs')
    .select(
      `id, admin_id, action, target_type, target_id, before, after, ip_address, created_at,
       users!admin_id(profiles(display_name, username))`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.action)      query = query.ilike('action', `%${params.action}%`)
  if (params.target_type) query = query.eq('target_type', params.target_type)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as AuditRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ShieldIcon className="w-6 h-6 text-indigo-400" />
        <div>
          <h1 className="text-2xl font-bold text-white">Audit Logs</h1>
          <p className="text-gray-400 mt-0.5 text-sm">Append-only record of all admin actions — {(count ?? 0).toLocaleString()} entries</p>
        </div>
      </div>

      {/* Filters */}
      <form className="flex flex-wrap gap-3">
        <input
          name="action" type="search" defaultValue={params.action ?? ''}
          placeholder="Filter by action…"
          className="input-glass w-56"
        />
        <select name="target_type" defaultValue={params.target_type ?? ''}
          className="input-glass">
          <option value="">All target types</option>
          {['user', 'post', 'comment', 'payout', 'gift', 'credit_package', 'config', 'kyc', 'stream'].map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/audit-logs" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[1000px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">When</th>
              <th className="text-left px-5 py-3">Admin</th>
              <th className="text-left px-5 py-3">Action</th>
              <th className="text-left px-5 py-3">Target</th>
              <th className="text-left px-5 py-3">After</th>
              <th className="text-left px-5 py-3">IP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(log => {
              const color = ACTION_COLOR[log.action] ?? 'text-gray-300'
              const afterStr = log.after
                ? Object.entries(log.after)
                    .filter(([k]) => k !== 'reason')
                    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
                    .join(', ')
                    .slice(0, 80)
                : null
              return (
                <tr key={log.id}>
                  <td className="px-5 py-3 text-gray-500 text-xs whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-5 py-3">
                    {log.users?.profiles
                      ? <div>
                          <div className="text-white text-xs">{log.users?.profiles.display_name}</div>
                          <div className="text-gray-500 text-[10px]">@{log.users?.profiles.username}</div>
                        </div>
                      : <span className="text-gray-600 text-xs font-mono">system</span>}
                  </td>
                  <td className={`px-5 py-3 text-xs font-mono font-medium ${color}`}>
                    {log.action}
                    {log.after?.reason != null && (
                      <p className="text-gray-500 font-normal font-sans text-[10px] mt-0.5">
                        &ldquo;{String(log.after.reason).slice(0, 60)}&rdquo;
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-xs">
                    {log.target_type && <span className="font-mono">{log.target_type}</span>}
                    {log.target_id && <p className="text-gray-600 text-[10px] font-mono">{log.target_id.slice(0, 8)}…</p>}
                  </td>
                  <td className="px-5 py-3 text-gray-500 text-[10px] font-mono max-w-xs truncate">
                    {afterStr ?? '—'}
                  </td>
                  <td className="px-5 py-3 text-gray-600 text-xs font-mono">
                    {log.ip_address ?? '—'}
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-gray-500">No audit log entries found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} entries)</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">Previous</a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">Next</a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
