import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Search, Radio, CheckCircle, Play } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Search',
  description: 'Search creators, posts, and live streams on liveguys.',
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

type Tab = 'creators' | 'posts' | 'streams'

interface SearchResults {
  posts:    PostResult[]
  creators: CreatorResult[]
  streams:  StreamResult[]
  source:   string
}

interface PostResult {
  id:                   string
  type:                 string
  caption:              string
  thumbnail_url:        string | null
  creator_id:           string
  creator_username:     string
  creator_display_name: string
  view_count:           number
}

interface CreatorResult {
  id:             string
  username:       string
  display_name:   string
  bio:            string | null
  avatar_url:     string | null
  follower_count: number
  is_verified:    boolean
  is_live:        boolean
}

interface StreamResult {
  id:                   string
  title:                string
  creator_username:     string
  creator_display_name: string
  viewer_count:         number
}

const GRADIENTS = [
  'linear-gradient(135deg,#7c3aed,#ec4899)',
  'linear-gradient(135deg,#0ea5e9,#6366f1)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#10b981,#3b82f6)',
]
function bg(s: string) { return GRADIENTS[s.charCodeAt(0) % GRADIENTS.length]! }

async function fetchResults(q: string, tab: Tab): Promise<SearchResults> {
  try {
    const res = await fetch(
      `${API}/api/search?q=${encodeURIComponent(q)}&type=${tab}&limit=30`,
      { cache: 'no-store' }
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body = await res.json() as { data: SearchResults }
    return body.data
  } catch {
    return { posts: [], creators: [], streams: [], source: 'error' }
  }
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tab?: string }>
}) {
  const params = await searchParams
  const q      = (params.q ?? '').trim()
  const tab    = (['creators', 'posts', 'streams'].includes(params.tab ?? '')
    ? params.tab as Tab
    : 'creators')

  const results = q ? await fetchResults(q, tab) : null

  return (
    <main className="max-w-3xl mx-auto px-4 pt-20 pb-24">
      <h1 className="text-2xl font-bold text-white mb-6">Search</h1>

      {/* Search form */}
      <form className="flex gap-3 mb-8" role="search">
        <label className="flex-1 relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-text-muted)' }} />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search creators, posts, streams…"
            autoFocus
            className="input-glass pl-9 w-full"
            aria-label="Search"
          />
        </label>
        {/* preserve tab in form submission */}
        <input type="hidden" name="tab" value={tab} />
        <button type="submit" className="btn-brand px-5 py-2 text-sm">Search</button>
      </form>

      {/* Tabs */}
      {q && (
        <nav className="flex gap-1 mb-6" role="tablist" aria-label="Search categories">
          {(['creators', 'posts', 'streams'] as Tab[]).map(t => (
            <Link
              key={t}
              href={`?q=${encodeURIComponent(q)}&tab=${t}`}
              role="tab"
              aria-selected={tab === t}
              className="px-4 py-2 rounded-xl text-sm font-medium capitalize transition-all"
              style={{
                background:  tab === t ? 'rgba(168,85,247,0.15)' : 'rgba(255,255,255,0.04)',
                color:       tab === t ? '#c084fc' : 'var(--color-text-secondary)',
                border:      `1px solid ${tab === t ? 'rgba(168,85,247,0.4)' : 'var(--color-glass-border)'}`,
              }}
            >
              {t}
            </Link>
          ))}
        </nav>
      )}

      {/* Results */}
      {!q && (
        <p className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
          Enter a search term above
        </p>
      )}

      {q && results && tab === 'creators' && (
        <CreatorResults creators={results.creators} q={q} />
      )}
      {q && results && tab === 'posts' && (
        <PostResults posts={results.posts} q={q} />
      )}
      {q && results && tab === 'streams' && (
        <StreamResults streams={results.streams} q={q} />
      )}
    </main>
  )
}

function CreatorResults({ creators, q }: { creators: CreatorResult[]; q: string }) {
  if (creators.length === 0) {
    return <EmptyState q={q} type="creators" />
  }
  return (
    <ul className="space-y-3" role="list">
      {creators.map(c => (
        <li key={c.id}>
          <Link
            href={`/${c.username}`}
            className="flex items-center gap-4 p-4 rounded-xl transition-colors hover:bg-white/5"
            style={{ border: '1px solid var(--color-glass-border)', background: 'var(--color-glass-100)' }}
          >
            {c.avatar_url ? (
              <img src={c.avatar_url} alt={c.display_name} width={48} height={48}
                className="w-12 h-12 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold text-white shrink-0"
                style={{ background: bg(c.id) }}>
                {c.display_name?.[0]?.toUpperCase() ?? '?'}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-white truncate">{c.display_name}</span>
                {c.is_verified && <CheckCircle size={14} className="text-blue-400 shrink-0" />}
                {c.is_live && (
                  <span className="flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                    style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
                    <Radio size={8} /> LIVE
                  </span>
                )}
              </div>
              <p className="text-sm truncate" style={{ color: 'var(--color-text-muted)' }}>
                @{c.username} · {c.follower_count.toLocaleString()} followers
              </p>
              {c.bio && (
                <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--color-text-muted)' }}>{c.bio}</p>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function PostResults({ posts, q }: { posts: PostResult[]; q: string }) {
  if (posts.length === 0) {
    return <EmptyState q={q} type="posts" />
  }
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3" role="list">
      {posts.map(p => (
        <li key={p.id}>
          <Link href={`/${p.creator_username}/p/${p.id}`}
            className="block rounded-xl overflow-hidden transition-transform hover:scale-[1.02]"
            style={{ border: '1px solid var(--color-glass-border)', background: 'var(--color-glass-100)' }}
          >
            <div className="aspect-[9/16] relative">
              {p.thumbnail_url ? (
                <img src={p.thumbnail_url} alt={p.caption || 'Post'} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center"
                  style={{ background: 'var(--color-glass-200)' }}>
                  <Play size={24} className="opacity-40 text-white" />
                </div>
              )}
              <div className="absolute bottom-2 left-2 flex items-center gap-1 text-white text-xs font-medium">
                <Play size={10} />
                {p.view_count >= 1000 ? `${(p.view_count / 1000).toFixed(1)}K` : p.view_count}
              </div>
            </div>
            <div className="p-2">
              <p className="text-xs font-medium text-white truncate">{p.caption || '—'}</p>
              <p className="text-[10px] truncate mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                @{p.creator_username}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function StreamResults({ streams, q }: { streams: StreamResult[]; q: string }) {
  if (streams.length === 0) {
    return <EmptyState q={q} type="live streams" />
  }
  return (
    <ul className="space-y-3" role="list">
      {streams.map(s => (
        <li key={s.id}>
          <Link href={`/live/${s.id}`}
            className="flex items-center gap-4 p-4 rounded-xl transition-colors hover:bg-white/5"
            style={{ border: '1px solid var(--color-glass-border)', background: 'var(--color-glass-100)' }}
          >
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)' }}>
              <Radio size={20} className="text-red-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-white truncate">{s.title}</p>
              <p className="text-sm truncate" style={{ color: 'var(--color-text-muted)' }}>
                @{s.creator_username} · {s.viewer_count.toLocaleString()} viewers
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0"
              style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
              LIVE
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function EmptyState({ q, type }: { q: string; type: string }) {
  return (
    <div className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
      <p className="text-lg font-medium text-white">No {type} found</p>
      <p className="text-sm mt-1">No results for &ldquo;{q}&rdquo;</p>
    </div>
  )
}
