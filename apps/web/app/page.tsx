import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Radio, Users, Zap, ChevronRight, Play, Star } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

const GRADIENTS = [
  ['#7c3aed', '#ec4899'], ['#0ea5e9', '#6366f1'], ['#f59e0b', '#ef4444'],
  ['#10b981', '#3b82f6'], ['#ec4899', '#f59e0b'], ['#8b5cf6', '#06b6d4'],
]
function pickGradient(id: string) { return GRADIENTS[id.charCodeAt(0) % GRADIENTS.length]! }

interface Post {
  id:            string
  type:          string
  caption:       string | null
  hls_url:       string | null
  thumbnail_url: string | null
  like_count:    number
  comment_count: number
  save_count:    number
  view_count:    number
  published_at:  string
  profiles: { display_name: string; username: string; avatar_url: string | null; is_verified: boolean } | null
}

interface HomeStream {
  id: string; title: string; creator: string; viewers: number
  color1: string; color2: string; thumbnailUrl?: string | null
}
interface HomeCreator {
  id: string; name: string; username: string; initials: string
  avatarUrl: string | null; isVerified: boolean
  gradient: string; followers: string; isLive: boolean
}

async function getFeedPosts(): Promise<Post[]> {
  try {
    const res = await fetch(`${API}/api/posts/feed?limit=12`, { next: { revalidate: 30 } })
    if (!res.ok) return []
    const json = await res.json() as { data?: { items: Post[] } }
    return json.data?.items ?? []
  } catch {
    return []
  }
}

async function getHomeStreams(): Promise<HomeStream[]> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('live_sessions')
      .select('id, title, viewer_count, thumbnail_url, creator_id, users!creator_id(profiles(display_name))')
      .eq('status', 'live')
      .order('viewer_count', { ascending: false })
      .limit(4)
    if (!data?.length) return []
    return (data as unknown as Array<{
      id: string; title: string | null; viewer_count: number; thumbnail_url: string | null
      creator_id: string; users: { profiles: { display_name: string } | null } | null
    }>).map(s => {
      const [c1, c2] = pickGradient(s.id)
      return {
        id: s.id,
        title: s.title ?? 'Live stream',
        creator: s.users?.profiles?.display_name ?? 'Creator',
        viewers: s.viewer_count,
        color1: c1!,
        color2: c2!,
        thumbnailUrl: s.thumbnail_url,
      }
    })
  } catch { return [] }
}

async function getHomeCreators(): Promise<HomeCreator[]> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, is_verified, follower_count, user_id')
      .eq('is_creator', true)
      .eq('is_featured', true)
      .order('follower_count', { ascending: false })
      .limit(6)
    let creators = data ?? []
    if (!creators.length) {
      const { data: topCreators } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, is_verified, follower_count, user_id')
        .eq('is_creator', true)
        .order('follower_count', { ascending: false })
        .limit(6)
      creators = topCreators ?? []
    }
    if (!creators.length) return []
    const userIds = (creators as Array<{ user_id: string }>).map(d => d.user_id)
    const { data: liveSessions } = await supabase
      .from('live_sessions')
      .select('creator_id')
      .eq('status', 'live')
      .in('creator_id', userIds)
    const liveSet = new Set((liveSessions ?? []).map((s: { creator_id: string }) => s.creator_id))
    return (creators as unknown as Array<{
      id: string; username: string; display_name: string
      avatar_url: string | null; is_verified: boolean
      follower_count: number; user_id: string
    }>).map(p => {
      const [c1, c2] = pickGradient(p.id)
      const followers = p.follower_count >= 1000
        ? `${(p.follower_count / 1000).toFixed(0)}K`
        : String(p.follower_count)
      return {
        id: p.id,
        name: p.display_name,
        username: p.username,
        initials: (p.display_name[0] ?? '?').toUpperCase(),
        avatarUrl: p.avatar_url,
        isVerified: p.is_verified,
        gradient: `linear-gradient(135deg,${c1},${c2})`,
        followers,
        isLive: liveSet.has(p.user_id),
      }
    })
  } catch { return [] }
}

async function getPlatformStats() {
  try {
    const supabase = await createClient()
    const [{ count: creatorCount }, { count: memberCount }, { count: liveCount }] = await Promise.all([
      supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('is_creator', true),
      supabase.from('profiles').select('*', { count: 'exact', head: true }),
      supabase.from('live_sessions').select('*', { count: 'exact', head: true }).eq('status', 'live'),
    ])
    return {
      creators: creatorCount ?? 0,
      members: memberCount ?? 0,
      liveNow: liveCount ?? 0,
    }
  } catch { return { creators: 0, members: 0, liveNow: 0 } }
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M+`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K+`
  return String(n)
}

export default async function HomePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const [posts, liveStreams, topCreators, stats] = await Promise.all([
    getFeedPosts(),
    getHomeStreams(),
    getHomeCreators(),
    getPlatformStats(),
  ])

  return (
    <>
      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="relative flex flex-col items-center justify-center min-h-screen text-center px-4 pt-14">
        {/* Ambient glow */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden
        >
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[600px] rounded-full opacity-30"
            style={{
              background: 'radial-gradient(ellipse, rgba(168,85,247,0.35) 0%, rgba(236,72,153,0.20) 40%, transparent 70%)',
              filter: 'blur(60px)',
            }}
          />
        </div>

        {/* Live pill */}
        <div className="relative inline-flex items-center gap-2 mb-8 px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide glass">
          <span className="badge-live">LIVE</span>
          <span style={{ color: 'var(--color-text-secondary)' }}>{stats.liveNow > 0 ? `${stats.liveNow.toLocaleString()} creators online right now` : 'Live streaming platform'}</span>
        </div>

        {/* Headline */}
        <h1 className="relative text-5xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none max-w-3xl">
          <span className="text-white">Watch. Connect.</span>
          <br />
          <span className="gradient-text">Go Live.</span>
        </h1>

        <p
          className="relative mt-6 text-lg sm:text-xl max-w-xl leading-relaxed"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Stream, subscribe, and support your favorite creators on the platform built for real connection.
        </p>

        {/* CTA buttons */}
        <div className="relative flex flex-wrap items-center justify-center gap-3 mt-10">
          <Link href="/live" className="btn-brand text-base px-7 py-3 flex items-center gap-2">
            <Radio size={16} />
            Watch Live
          </Link>
          <Link href="/register" className="btn-glass text-base px-7 py-3">
            Create Account
          </Link>
        </div>

        {/* Stats row */}
        <div
          className="relative flex flex-wrap items-center justify-center gap-8 mt-16 text-sm"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {[
            { value: formatCount(stats.creators), label: 'Creators' },
            { value: formatCount(stats.members),  label: 'Members' },
            { value: '99.9%', label: 'Uptime' },
          ].map(s => (
            <div key={s.label} className="flex flex-col items-center gap-0.5">
              <span className="text-2xl font-bold text-white">{s.value}</span>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Trending Streams ─────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 md:px-6 py-20">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-white">Trending Live</h2>
            <p className="text-sm mt-1" style={{ color: 'var(--color-text-muted)' }}>
              Happening right now
            </p>
          </div>
          <Link
            href="/live"
            className="flex items-center gap-1 text-sm font-medium transition-colors"
            style={{ color: 'var(--color-brand-purple)' }}
          >
            See all <ChevronRight size={14} />
          </Link>
        </div>

        {/* Stream cards grid */}
        {liveStreams.length === 0 ? (
          <div className="text-center py-10" style={{ color: 'var(--color-text-muted)' }}>
            <p className="text-sm">No live streams right now — check back soon</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {liveStreams.map(stream => (
              <StreamCard key={stream.id} stream={stream} />
            ))}
          </div>
        )}
      </section>

      {/* ── Featured Creators ────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 md:px-6 py-10 pb-20">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-white">Top Creators</h2>
            <p className="text-sm mt-1" style={{ color: 'var(--color-text-muted)' }}>
              Follow the best
            </p>
          </div>
          <Link
            href="/creators"
            className="flex items-center gap-1 text-sm font-medium transition-colors"
            style={{ color: 'var(--color-brand-purple)' }}
          >
            Browse <ChevronRight size={14} />
          </Link>
        </div>

        {topCreators.length === 0 ? (
          <div className="text-center py-10" style={{ color: 'var(--color-text-muted)' }}>
            <p className="text-sm">No creators yet — be the first!</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {topCreators.map(c => (
              <CreatorCard key={c.id} creator={c} />
            ))}
          </div>
        )}
      </section>

      {/* ── Recent Feed ──────────────────────────────────────── */}
      {posts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 md:px-6 py-10 pb-24">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-2xl font-bold text-white">Latest Posts</h2>
            <Link
              href="/feed"
              className="flex items-center gap-1 text-sm font-medium"
              style={{ color: 'var(--color-brand-purple)' }}
            >
              View feed <ChevronRight size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {posts.map(post => <PostCard key={post.id} post={post} />)}
          </div>
        </section>
      )}

      {/* ── CTA Banner ───────────────────────────────────────── */}
      <section className="max-w-4xl mx-auto px-4 md:px-6 pb-28">
        <div
          className="glass rounded-2xl p-10 text-center relative overflow-hidden"
          style={{ borderColor: 'rgba(168,85,247,0.25)' }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse 80% 60% at 50% 0%, rgba(168,85,247,0.12) 0%, transparent 70%)',
            }}
            aria-hidden
          />
          <Zap size={32} className="mx-auto mb-4 text-purple-400" />
          <h2 className="text-3xl font-bold text-white mb-3">Ready to go live?</h2>
          <p className="mb-8 max-w-md mx-auto" style={{ color: 'var(--color-text-secondary)' }}>
            Create your free account and start streaming to thousands of fans in minutes.
          </p>
          <Link href="/register" className="btn-brand text-base px-8 py-3.5 inline-flex">
            Start for free
          </Link>
        </div>
      </section>
    </>
  )
}

/* ── Sub-components ──────────────────────────────────────── */

function StreamCard({ stream }: { stream: HomeStream }) {
  return (
    <Link href={`/live/${stream.id}`} className="stream-card glass-sm group block">
      <div className="relative aspect-[9/14] bg-gray-900 rounded-xl overflow-hidden">
        {stream.thumbnailUrl ? (
          <img src={stream.thumbnailUrl} alt={stream.title} className="absolute inset-0 w-full h-full object-cover" />
        ) : null}
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(135deg, ${stream.color1}, ${stream.color2})`,
            opacity: stream.thumbnailUrl ? 0.4 : 0.7,
          }}
        />
        <div className="absolute inset-0 flex flex-col justify-between p-3">
          <div className="flex items-start justify-between">
            <span className="badge-live text-[10px] px-2 py-0.5">LIVE</span>
            <span
              className="flex items-center gap-1 text-[10px] font-medium text-white/80 glass-sm px-1.5 py-0.5 rounded-full"
              style={{ backdropFilter: 'blur(8px)', background: 'rgba(0,0,0,0.4)' }}
            >
              <Users size={9} />
              {stream.viewers.toLocaleString()}
            </span>
          </div>
          <div>
            <p className="text-white text-xs font-semibold leading-tight line-clamp-2 mb-1">
              {stream.title}
            </p>
            <p className="text-white/60 text-[10px]">{stream.creator}</p>
          </div>
        </div>
      </div>
    </Link>
  )
}

function CreatorCard({ creator }: { creator: HomeCreator }) {
  return (
    <Link
      href={`/@${creator.username}`}
      className="flex flex-col items-center gap-2 p-3 rounded-xl transition-colors hover:bg-white/5 text-center"
    >
      <div className="relative">
        {/* Avatar ring */}
        <div
          className="w-14 h-14 rounded-full p-[2px]"
          style={{ background: creator.gradient }}
        >
          {creator.avatarUrl ? (
            <img
              src={creator.avatarUrl}
              alt={creator.name}
              width={56}
              height={56}
              className="w-full h-full rounded-full object-cover"
              style={{ background: 'var(--color-bg-two)' }}
            />
          ) : (
            <div
              className="w-full h-full rounded-full flex items-center justify-center text-lg font-bold text-white"
              style={{ background: 'var(--color-bg-two)' }}
            >
              {creator.initials}
            </div>
          )}
        </div>
        {/* Live indicator */}
        {creator.isLive && (
          <span
            className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center"
            style={{ background: '#ef4444', borderColor: 'var(--color-bg-base)' }}
          >
            <Radio size={8} className="text-white" />
          </span>
        )}
        {/* Verified badge */}
        {creator.isVerified && !creator.isLive && (
          <span
            className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center"
            style={{ background: '#3b82f6', borderColor: 'var(--color-bg-base)' }}
          >
            <Star size={8} className="text-white" />
          </span>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold text-white leading-tight">{creator.name}</p>
        <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
          {creator.followers}
        </p>
      </div>
    </Link>
  )
}

function PostCard({ post }: { post: Post }) {
  const profile = post.profiles
  const thumb   = post.thumbnail_url ?? post.hls_url

  return (
    <Link href={`/posts/${post.id}`} className="group block">
      <div className="relative aspect-[9/16] bg-gray-900 rounded-xl overflow-hidden">
        {thumb ? (
          <img
            src={thumb}
            alt={post.caption ?? ''}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{ background: 'linear-gradient(135deg, #1a1a26, #0d0d12)' }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
        {post.type === 'video' && (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center">
              <Play size={16} className="text-white ml-0.5" fill="white" />
            </div>
          </div>
        )}
        <div className="absolute bottom-0 left-0 right-0 p-2.5">
          <p className="text-white text-xs font-medium leading-tight line-clamp-2">
            {post.caption}
          </p>
          <div className="flex items-center gap-1 mt-1">
            <span className="text-white/50 text-[10px]">@{profile?.username ?? '?'}</span>
            {profile?.is_verified && <Star size={8} className="text-blue-400" fill="currentColor" />}
          </div>
        </div>
      </div>
    </Link>
  )
}

