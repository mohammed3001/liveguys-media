import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Search, Radio, CheckCircle } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Creators',
  description: 'Discover and follow the best creators on liveguys.',
}

interface CreatorRow {
  user_id:        string
  username:       string
  display_name:   string
  bio:            string | null
  avatar_url:     string | null
  is_verified:    boolean
  follower_count: number
  post_count:     number
  is_live:        boolean
}

const GRADIENTS = [
  'linear-gradient(135deg, #7c3aed, #ec4899)',
  'linear-gradient(135deg, #0ea5e9, #6366f1)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #10b981, #3b82f6)',
  'linear-gradient(135deg, #ec4899, #f59e0b)',
  'linear-gradient(135deg, #8b5cf6, #06b6d4)',
]
function bg(id: string) { return GRADIENTS[id.charCodeAt(0) % GRADIENTS.length]! }

export default async function CreatorsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>
}) {
  const params  = await searchParams
  const page    = Math.max(1, Number(params.page ?? 1))
  const limit   = 30
  const offset  = (page - 1) * limit
  const q       = params.q?.trim() ?? ''

  const supabase = await createClient()

  // Get creator profiles joined with user data
  let query = supabase
    .from('profiles')
    .select(
      `user_id, username, display_name, bio, avatar_url, is_verified, follower_count, post_count`,
      { count: 'exact' }
    )
    .eq('is_creator', true)
    .order('follower_count', { ascending: false })
    .range(offset, offset + limit - 1)

  if (q) {
    query = query.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
  }

  const { data, count } = await query

  // Check which creators are live
  const rows = (data ?? []) as unknown as Omit<CreatorRow, 'is_live'>[]
  let liveSet = new Set<string>()

  if (rows.length > 0) {
    const userIds = rows.map(r => r.user_id)
    const { data: liveSessions } = await supabase
      .from('live_sessions')
      .select('creator_id')
      .eq('status', 'live')
      .in('creator_id', userIds)
    liveSet = new Set((liveSessions ?? []).map(s => s.creator_id))
  }

  const creators: CreatorRow[] = rows.map(r => ({ ...r, is_live: liveSet.has(r.user_id) }))
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-6 pt-20 pb-24">

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-1">Creators</h1>
        <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
          {count != null ? `${count.toLocaleString()} creators` : 'Discover creators'} on liveguys
        </p>
      </div>

      {/* Search */}
      <form className="mb-8 flex gap-3 max-w-md" role="search">
        <label className="flex-1 relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-text-muted)' }} />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search creators…"
            className="input-glass pl-9"
            aria-label="Search creators"
          />
        </label>
        <button type="submit" className="btn-brand px-5 py-2 text-sm">Search</button>
        {q && <Link href="/creators" className="btn-glass px-4 py-2 text-sm">Clear</Link>}
      </form>

      {/* Grid */}
      {creators.length === 0 ? (
        <div className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
          <p className="text-lg font-medium">No creators found</p>
          {q && <p className="text-sm mt-1">Try a different search term</p>}
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4" role="list">
          {creators.map(creator => (
            <li key={creator.user_id}>
              <Link href={`/${creator.username}`} className="group flex flex-col items-center gap-3 p-4 rounded-xl transition-colors hover:bg-white/5 text-center">
                {/* Avatar */}
                <div className="relative">
                  {creator.avatar_url ? (
                    <img
                      src={creator.avatar_url}
                      alt={creator.display_name}
                      width={64}
                      height={64}
                      className="w-16 h-16 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-bold text-white"
                      style={{ background: bg(creator.user_id) }}
                    >
                      {creator.display_name?.[0]?.toUpperCase() ?? creator.username[0]?.toUpperCase() ?? '?'}
                    </div>
                  )}

                  {/* Live ring */}
                  {creator.is_live && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center"
                      style={{ background: '#ef4444', borderColor: 'var(--color-bg-base)' }}
                      aria-label="Currently live"
                    >
                      <Radio size={9} className="text-white" />
                    </span>
                  )}
                </div>

                {/* Name */}
                <div className="w-full">
                  <div className="flex items-center justify-center gap-1 mb-0.5">
                    <span className="text-sm font-semibold text-white truncate max-w-[100px]">
                      {creator.display_name}
                    </span>
                    {creator.is_verified && (
                      <CheckCircle size={12} className="text-blue-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
                    @{creator.username}
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
                    {(creator.follower_count ?? 0).toLocaleString()} followers
                  </p>
                </div>
              </Link>
            </li>
          ))}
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
