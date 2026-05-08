import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { RadioIcon, UsersIcon, GiftIcon, ClockIcon, CheckCircleIcon, XCircleIcon } from 'lucide-react'

interface StreamRow {
  id: string
  title: string | null
  status: 'pending' | 'live' | 'ended' | 'error'
  is_private: boolean
  viewer_count: number
  peak_viewer_count: number | null
  gift_total_credits: number | null
  started_at: string | null
  ended_at: string | null
  created_at: string
  creator_id: string
  users: { profiles: { display_name: string; username: string; avatar_url: string | null } | null } | null
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-yellow-900/50 text-yellow-400' },
  live:    { label: 'LIVE',    cls: 'bg-red-900/50 text-red-400 animate-pulse' },
  ended:   { label: 'Ended',   cls: 'bg-gray-800 text-gray-500' },
  error:   { label: 'Error',   cls: 'bg-orange-900/50 text-orange-400' },
}

function duration(started: string | null, ended: string | null): string {
  if (!started) return '—'
  const end = ended ? new Date(ended) : new Date()
  const sec = Math.floor((end.getTime() - new Date(started).getTime()) / 1000)
  const h   = Math.floor(sec / 3600)
  const m   = Math.floor((sec % 3600) / 60)
  const s   = sec % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export default async function StreamsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 30
  const offset = (page - 1) * limit

  const supabase = await createClient()

  const [
    { count: totalStreams },
    { count: liveNow },
    { count: endedStreams },
    totalGiftsResult,
  ] = await Promise.all([
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }),
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }).eq('status', 'live'),
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }).eq('status', 'ended'),
    supabase.from('live_sessions').select('gift_total_credits').eq('status', 'ended'),
  ])

  const totalGifts = (totalGiftsResult.data ?? [])
    .reduce((sum, r) => sum + Number(r.gift_total_credits ?? 0), 0)

  let query = supabase
    .from('live_sessions')
    .select(
      `id, title, status, is_private, viewer_count, peak_viewer_count,
       gift_total_credits, started_at, ended_at, created_at, creator_id,
       users!creator_id(profiles(display_name, username, avatar_url))`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.status) query = query.eq('status', params.status)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as StreamRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Live Streams</h1>
        <p className="text-gray-400 mt-1 text-sm">Monitor and manage live streaming sessions</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Streams',  value: (totalStreams ?? 0).toLocaleString(), icon: <RadioIcon className="w-5 h-5 text-indigo-400" />,    cls: '' },
          { label: 'Live Now',       value: (liveNow     ?? 0).toLocaleString(), icon: <RadioIcon className="w-5 h-5 text-red-400" />,        cls: (liveNow ?? 0) > 0 ? 'border-red-900/40' : '' },
          { label: 'Ended',          value: (endedStreams ?? 0).toLocaleString(), icon: <CheckCircleIcon className="w-5 h-5 text-gray-400" />, cls: '' },
          { label: 'Total Gifts',    value: totalGifts.toLocaleString() + ' cr',  icon: <GiftIcon className="w-5 h-5 text-yellow-400" />,      cls: '' },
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
          {['pending', 'live', 'ended', 'error'].map(s => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/streams" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[1000px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Creator</th>
              <th className="text-left px-5 py-3">Title</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Type</th>
              <th className="text-right px-5 py-3">Viewers</th>
              <th className="text-right px-5 py-3">Peak</th>
              <th className="text-right px-5 py-3">Gifts</th>
              <th className="text-left px-5 py-3">Duration</th>
              <th className="text-left px-5 py-3">Started</th>
              <th className="px-5 py-3 w-20"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(stream => {
              const badge = STATUS_BADGE[stream.status] ?? STATUS_BADGE.ended
              return (
                <tr key={stream.id} className="group">
                  <td className="px-5 py-3">
                    <div className="text-white text-xs font-medium">{stream.users?.profiles?.display_name ?? '—'}</div>
                    <div className="text-gray-500 text-[10px]">@{stream.users?.profiles?.username ?? '—'}</div>
                  </td>

                  <td className="px-5 py-3 max-w-xs">
                    <p className="text-gray-300 text-xs truncate">
                      {stream.title ?? <span className="text-gray-600 italic">Untitled</span>}
                    </p>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>{badge.label}</span>
                  </td>

                  <td className="px-5 py-3">
                    {stream.is_private
                      ? <span className="text-xs text-purple-400">Private</span>
                      : <span className="text-xs text-gray-400">Public</span>}
                  </td>

                  <td className="px-5 py-3 text-right text-gray-300 font-mono text-xs">
                    {stream.viewer_count.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-blue-400 font-mono text-xs">
                    {(stream.peak_viewer_count ?? 0).toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-yellow-400 font-mono text-xs">
                    {(stream.gift_total_credits ?? 0).toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-gray-400 text-xs">
                    {duration(stream.started_at, stream.ended_at)}
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {stream.started_at ? new Date(stream.started_at).toLocaleDateString() : '—'}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <Link href={`/users/${stream.creator_id}`}
                      className="text-gray-600 hover:text-indigo-400 text-xs transition-colors opacity-0 group-hover:opacity-100">
                      Creator →
                    </Link>
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="px-5 py-10 text-center text-gray-500">No streams found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} streams)</span>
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
