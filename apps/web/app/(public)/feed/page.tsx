import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Play, Heart, MessageCircle, Eye, Star, Lock } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Feed',
  description: 'Discover the latest videos and posts from creators on liveguys.',
}

interface PostRow {
  id:                string
  type:              string
  caption:           string | null
  thumbnail_url:     string | null
  hls_url:           string | null
  visibility:        string
  view_count:        number
  like_count:        number
  comment_count:     number
  published_at:      string
  creator_id:        string
  profiles: {
    username:     string
    display_name: string
    avatar_url:   string | null
    is_verified:  boolean
  } | null
}

const GRADIENTS = [
  'linear-gradient(135deg, #1a1a26, #0d0d12)',
  'linear-gradient(135deg, #12121a, #1a1a26)',
  'linear-gradient(135deg, #0d0d12, #18181f)',
]
function bg(id: string) { return GRADIENTS[id.charCodeAt(0) % GRADIENTS.length]! }

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 60)  return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24)  return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 30)  return `${d}d`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; page?: string }>
}) {
  const params  = await searchParams
  const page    = Math.max(1, Number(params.page ?? 1))
  const limit   = 24
  const offset  = (page - 1) * limit
  const type    = params.type ?? 'all'

  const supabase = await createClient()

  // Blocks exclusion — only for authenticated sessions
  const { data: { user } } = await supabase.auth.getUser()
  const blockedCreatorIds: string[] = []
  if (user) {
    const { data: blockRows } = await supabase
      .from('blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`)
    for (const row of blockRows ?? []) {
      blockedCreatorIds.push(
        (row as { blocker_id: string; blocked_id: string }).blocker_id === user.id
          ? (row as { blocker_id: string; blocked_id: string }).blocked_id
          : (row as { blocker_id: string; blocked_id: string }).blocker_id
      )
    }
  }

  let query = supabase
    .from('posts')
    .select(
      `id, type, caption, thumbnail_url, hls_url, visibility,
       view_count, like_count, comment_count, published_at, creator_id,
       profiles:creator_id(username, display_name, avatar_url, is_verified)`,
      { count: 'exact' }
    )
    .eq('visibility', 'public')
    .eq('moderation_status', 'approved')
    .is('deleted_at', null)
    .order('engagement_score', { ascending: false })
    .order('published_at',    { ascending: false })
    .range(offset, offset + limit - 1)

  if (type === 'video') query = query.eq('type', 'video')
  if (type === 'image') query = query.eq('type', 'image')
  if (blockedCreatorIds.length > 0) {
    query = query.not('creator_id', 'in', `(${blockedCreatorIds.join(',')})`)
  }

  const { data, count } = await query
  const posts      = (data ?? []) as unknown as PostRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  const TABS = [
    { label: 'All',    value: 'all' },
    { label: 'Videos', value: 'video' },
    { label: 'Photos', value: 'image' },
  ]

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-6 pt-20 pb-24">

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-1">Feed</h1>
        <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
          Latest public content from creators
        </p>
      </div>

      {/* Tabs */}
      <nav className="flex gap-1 mb-8" aria-label="Content filter">
        {TABS.map(tab => {
          const active = type === tab.value
          return (
            <Link
              key={tab.value}
              href={`?type=${tab.value}`}
              className="px-4 py-2 rounded-xl text-sm font-medium transition-colors"
              style={active
                ? { background: 'rgba(168,85,247,0.15)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.3)' }
                : { color: 'var(--color-text-secondary)' }}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>

      {/* Grid */}
      {posts.length === 0 ? (
        <div className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
          <p className="text-lg font-medium">No posts yet</p>
          <p className="text-sm mt-1">Check back later</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3" role="list">
          {posts.map(post => {
            const profile = post.profiles
            const thumb   = post.thumbnail_url ?? post.hls_url

            return (
              <li key={post.id}>
                <article>
                  <Link href={`/${profile?.username ?? '_'}/p/${post.id}`} className="group block">
                    {/* Thumbnail */}
                    <div
                      className="relative aspect-[9/16] rounded-xl overflow-hidden mb-2"
                      style={{ background: bg(post.id) }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={post.caption ?? ''}
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="absolute inset-0" style={{ background: bg(post.id) }} />
                      )}

                      {/* Gradient overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                      {/* Type badge */}
                      {post.type === 'video' && (
                        <div
                          className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          style={{ background: 'rgba(0,0,0,0.6)' }}
                        >
                          <Play size={12} className="text-white ml-0.5" fill="white" />
                        </div>
                      )}

                      {/* PPV lock */}
                      {post.visibility === 'ppv' && (
                        <div className="absolute top-2 left-2">
                          <span className="flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                            style={{ background: 'rgba(168,85,247,0.35)', color: '#c084fc' }}>
                            <Lock size={8} /> PPV
                          </span>
                        </div>
                      )}

                      {/* Bottom: caption + stats */}
                      <div className="absolute bottom-0 left-0 right-0 p-2.5">
                        {post.caption && (
                          <p className="text-white text-xs font-medium leading-tight line-clamp-2 mb-1.5">
                            {post.caption}
                          </p>
                        )}
                        <div className="flex items-center gap-2.5 text-white/60 text-[10px]">
                          <span className="flex items-center gap-0.5">
                            <Heart size={9} /> {post.like_count.toLocaleString()}
                          </span>
                          <span className="flex items-center gap-0.5">
                            <Eye size={9} /> {post.view_count.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>

                  {/* Creator row */}
                  <Link href={`/${profile?.username ?? '_'}`} className="flex items-center gap-2 group">
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile.display_name}
                        width={22}
                        height={22}
                        className="w-5.5 h-5.5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0"
                        style={{ background: 'linear-gradient(135deg,#a855f7,#ec4899)' }}
                      >
                        {profile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                    )}
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-xs font-medium truncate group-hover:text-white transition-colors"
                        style={{ color: 'var(--color-text-secondary)' }}>
                        {profile?.display_name ?? 'Creator'}
                      </span>
                      {profile?.is_verified && <Star size={8} className="text-blue-400 shrink-0" fill="currentColor" />}
                    </div>
                    <span className="text-[10px] ml-auto shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                      {timeAgo(post.published_at)}
                    </span>
                  </Link>
                </article>
              </li>
            )
          })}
        </ul>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-10 text-sm" style={{ color: 'var(--color-text-muted)' }}>
          <span>Page {page} of {totalPages} · {count?.toLocaleString()} posts</span>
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
