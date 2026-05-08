import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Radio, Users, Lock, ChevronRight, CheckCircle } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Live Streams',
  description: 'Watch live streams from your favourite creators on liveguys.',
}

interface StreamRow {
  id:                 string
  title:              string | null
  status:             string
  is_private:         boolean
  viewer_count:       number
  peak_viewer_count:  number | null
  thumbnail_url:      string | null
  started_at:         string | null
  creator_id:         string
  users: {
    profiles: {
      display_name: string
      username:     string
      avatar_url:   string | null
      is_verified:  boolean
    } | null
  } | null
}

const GRADIENT_PAIRS = [
  ['#7c3aed', '#ec4899'],
  ['#0ea5e9', '#6366f1'],
  ['#f59e0b', '#ef4444'],
  ['#10b981', '#3b82f6'],
  ['#ec4899', '#f59e0b'],
  ['#8b5cf6', '#06b6d4'],
]

function gradient(id: string) {
  const idx = id.charCodeAt(0) % GRADIENT_PAIRS.length
  return `linear-gradient(135deg, ${GRADIENT_PAIRS[idx]![0]}, ${GRADIENT_PAIRS[idx]![1]})`
}

export default async function LivePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  const params  = await searchParams
  const page    = Math.max(1, Number(params.page ?? 1))
  const limit   = 24
  const offset  = (page - 1) * limit
  const status  = params.status ?? 'live'

  const supabase = await createClient()

  const [{ count: liveCount }, { count: allCount }] = await Promise.all([
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }).eq('status', 'live'),
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }).neq('status', 'pending'),
  ])

  let query = supabase
    .from('live_sessions')
    .select(
      `id, title, status, is_private, viewer_count, peak_viewer_count,
       thumbnail_url, started_at, creator_id,
       users!creator_id(profiles(display_name, username, avatar_url, is_verified))`,
      { count: 'exact' }
    )
    .order('viewer_count', { ascending: false })
    .range(offset, offset + limit - 1)

  if (status === 'live')  query = query.eq('status', 'live')
  if (status === 'ended') query = query.eq('status', 'ended')
  if (status === 'all')   query = query.neq('status', 'pending')

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as StreamRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  const TABS = [
    { label: 'Live Now', value: 'live',  count: liveCount  ?? 0 },
    { label: 'All',      value: 'all',   count: allCount   ?? 0 },
    { label: 'Ended',    value: 'ended', count: null },
  ]

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-6 pt-20 pb-24">

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-1">
          <Radio size={20} className="text-red-500" />
          <h1 className="text-2xl font-bold text-white">Live Streams</h1>
        </div>
        <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
          {(liveCount ?? 0).toLocaleString()} creator{liveCount !== 1 ? 's' : ''} broadcasting live
        </p>
      </div>

      {/* Tabs */}
      <nav className="flex gap-1 mb-8" aria-label="Stream filter">
        {TABS.map(tab => {
          const active = status === tab.value
          return (
            <Link
              key={tab.value}
              href={`?status=${tab.value}`}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
              style={active
                ? { background: 'rgba(168,85,247,0.15)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.3)' }
                : { color: 'var(--color-text-secondary)' }}
            >
              {tab.label}
              {tab.count !== null && (
                <span
                  className="text-xs px-1.5 py-0.5 rounded-full"
                  style={{ background: 'var(--color-glass-200)', color: 'var(--color-text-muted)' }}
                >
                  {tab.count.toLocaleString()}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Grid */}
      {rows.length === 0 ? (
        <div className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
          <Radio size={36} className="mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No streams right now</p>
          <p className="text-sm mt-1">Check back later or browse creators</p>
          <Link href="/creators" className="btn-brand mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm">
            Browse Creators <ChevronRight size={14} />
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4" role="list">
          {rows.map(stream => {
            const profile = stream.users?.profiles
            return (
              <li key={stream.id}>
                <Link href={`/live/${stream.id}`} className="group block">
                  {/* Thumbnail */}
                  <div
                    className="relative aspect-[9/14] rounded-xl overflow-hidden mb-3"
                    style={{ background: gradient(stream.id) }}
                  >
                    {stream.thumbnail_url && (
                      <img
                        src={stream.thumbnail_url}
                        alt={stream.title ?? ''}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                    {/* Top badges */}
                    <div className="absolute top-2 left-2 right-2 flex items-start justify-between">
                      {stream.status === 'live' ? (
                        <span className="badge-live text-[10px] px-2 py-0.5">LIVE</span>
                      ) : (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: 'rgba(0,0,0,0.6)', color: '#9898b0' }}
                        >
                          Ended
                        </span>
                      )}
                      <div className="flex items-center gap-1">
                        {stream.is_private && (
                          <span
                            className="flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                            style={{ background: 'rgba(0,0,0,0.6)', color: '#c084fc' }}
                          >
                            <Lock size={8} /> Private
                          </span>
                        )}
                        <span
                          className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full text-white/80"
                          style={{ background: 'rgba(0,0,0,0.6)' }}
                        >
                          <Users size={9} />
                          {stream.viewer_count.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Bottom info */}
                    <div className="absolute bottom-0 left-0 right-0 p-2.5">
                      <p className="text-white text-xs font-semibold leading-tight line-clamp-2">
                        {stream.title ?? 'Untitled stream'}
                      </p>
                    </div>
                  </div>

                  {/* Creator row */}
                  <div className="flex items-center gap-2">
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile.display_name}
                        width={24}
                        height={24}
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                        style={{ background: gradient(stream.creator_id) }}
                      >
                        {profile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                    )}
                    <div className="min-w-0 flex items-center gap-1">
                      <p className="text-xs font-medium truncate" style={{ color: 'var(--color-text-secondary)' }}>
                        {profile?.display_name ?? profile?.username ?? 'Unknown'}
                      </p>
                      {profile?.is_verified && (
                        <CheckCircle size={10} className="text-blue-400 shrink-0" />
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-10 text-sm" style={{ color: 'var(--color-text-muted)' }}>
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-glass px-4 py-2 text-sm">Previous</Link>
            )}
            {page < totalPages && (
              <Link href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-glass px-4 py-2 text-sm">Next</Link>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
