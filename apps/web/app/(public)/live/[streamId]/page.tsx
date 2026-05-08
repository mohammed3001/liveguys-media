import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { ChevronLeft, CheckCircle, Radio, Users, Gift } from 'lucide-react'
import { StreamPlayer } from '@/components/stream-player'
import { LiveChat } from '@/components/live-chat'
import { GiftButton } from '@/components/gift-button'

interface Props {
  params: Promise<{ streamId: string }>
}

interface StreamDetail {
  id:                string
  title:             string | null
  description:       string | null
  status:            string
  is_private:        boolean
  viewer_count:      number
  peak_viewer_count: number | null
  gift_total_credits: number | null
  hls_url:           string | null
  thumbnail_url:     string | null
  private_room_threshold: number | null
  started_at:        string | null
  ended_at:          string | null
  creator_id:        string
  users: {
    profiles: {
      display_name:  string
      username:      string
      avatar_url:    string | null
      is_verified:   boolean
      bio:           string | null
      follower_count: number
    } | null
  } | null
}

async function getStream(id: string): Promise<StreamDetail | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('live_sessions')
    .select(`
      id, title, description, status, is_private, viewer_count,
      peak_viewer_count, gift_total_credits, hls_url, thumbnail_url,
      private_room_threshold, started_at, ended_at, creator_id,
      users!creator_id(profiles(display_name, username, avatar_url, is_verified, bio, follower_count))
    `)
    .eq('id', id)
    .single()
  return data as unknown as StreamDetail | null
}

async function getRelatedStreams(creatorId: string, excludeId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('live_sessions')
    .select(`
      id, title, status, viewer_count, thumbnail_url, creator_id,
      users!creator_id(profiles(display_name, username))
    `)
    .eq('status', 'live')
    .neq('id', excludeId)
    .limit(6)
  return (data ?? []) as unknown as Pick<StreamDetail, 'id' | 'title' | 'status' | 'viewer_count' | 'thumbnail_url' | 'creator_id' | 'users'>[]
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { streamId } = await params
  const stream       = await getStream(streamId)
  if (!stream) return { title: 'Stream not found' }

  const profile  = stream.users?.profiles
  const name     = profile?.display_name ?? profile?.username ?? 'Creator'
  const title    = stream.title ?? `${name} is live`
  const siteUrl  = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'

  return {
    title,
    description: stream.description ?? `Watch ${name} live on liveguys`,
    openGraph: {
      type:   'website',
      url:    `${siteUrl}/live/${streamId}`,
      title:  `${title} · liveguys`,
      images: stream.thumbnail_url ? [{ url: stream.thumbnail_url, width: 1280, height: 720, alt: title }] : [],
    },
  }
}

const GRADIENTS = [
  'linear-gradient(135deg, #7c3aed, #ec4899)',
  'linear-gradient(135deg, #0ea5e9, #6366f1)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #10b981, #3b82f6)',
]
function bg(id: string) { return GRADIENTS[id.charCodeAt(0) % GRADIENTS.length]! }


export default async function WatchStreamPage({ params }: Props) {
  const { streamId } = await params
  const supabase     = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const isLoggedIn = !!user

  const [stream, related] = await Promise.all([
    getStream(streamId),
    getStream(streamId).then(s => s ? getRelatedStreams(s.creator_id, streamId) : []),
  ])

  if (!stream) notFound()

  const profile = stream.users?.profiles
  const isLive  = stream.status === 'live'

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-6 pt-20 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">

        {/* Left: Player + info */}
        <div className="space-y-5">
          {/* Back */}
          <Link href="/live" className="inline-flex items-center gap-1.5 text-sm transition-colors"
            style={{ color: 'var(--color-text-muted)' }}>
            <ChevronLeft size={16} /> All streams
          </Link>

          {/* Player */}
          <StreamPlayer
            streamId={stream.id}
            hlsUrl={stream.hls_url}
            thumbnailUrl={stream.thumbnail_url}
            title={stream.title}
            viewerCount={stream.viewer_count}
            isLive={isLive}
          />

          {/* Title + actions */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-white leading-tight mb-1">
                {stream.title ?? 'Live Stream'}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-sm" style={{ color: 'var(--color-text-muted)' }}>
                {isLive && (
                  <span className="flex items-center gap-1">
                    <Users size={13} /> {stream.viewer_count.toLocaleString()} viewers
                  </span>
                )}
                {stream.peak_viewer_count != null && (
                  <span>Peak: {stream.peak_viewer_count.toLocaleString()}</span>
                )}
                {stream.started_at && (
                  <time dateTime={stream.started_at}>
                    Started {new Date(stream.started_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                  </time>
                )}
              </div>
            </div>

            {isLive && (
              <GiftButton sessionId={streamId} isLoggedIn={isLoggedIn} />
            )}
          </div>

          {/* Description */}
          {stream.description && (
            <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {stream.description}
            </p>
          )}

          {/* Gifts total */}
          {(stream.gift_total_credits ?? 0) > 0 && (
            <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-text-muted)' }}>
              <Gift size={14} className="text-yellow-400" />
              <span>{stream.gift_total_credits!.toLocaleString()} credits gifted</span>
            </div>
          )}

          {/* Creator card */}
          <div className="glass rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name}
                  width={48}
                  height={48}
                  className="w-12 h-12 rounded-full object-cover shrink-0"
                />
              ) : (
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center text-base font-bold text-white shrink-0"
                  style={{ background: bg(stream.creator_id) }}
                >
                  {profile?.display_name?.[0]?.toUpperCase() ?? '?'}
                </div>
              )}
              <div>
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="font-semibold text-white">{profile?.display_name ?? 'Creator'}</span>
                  {profile?.is_verified && <CheckCircle size={14} className="text-blue-400" />}
                </div>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  @{profile?.username} · {(profile?.follower_count ?? 0).toLocaleString()} followers
                </div>
              </div>
            </div>
            {profile?.username && (
              <Link
                href={`/${profile.username}`}
                className="text-sm font-medium px-4 py-2 rounded-lg transition-colors"
                style={{ background: 'var(--color-glass-200)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-glass-border)' }}
              >
                View profile
              </Link>
            )}
          </div>
        </div>

        {/* Right: Sidebar */}
        <aside className="space-y-6">
          {/* Live Chat */}
          {isLive && (
            <section className="glass rounded-xl overflow-hidden flex flex-col h-96" aria-label="Live chat">
              <div className="px-4 py-3 border-b shrink-0" style={{ borderColor: 'var(--color-glass-border)' }}>
                <h2 className="text-sm font-semibold text-white">Live Chat</h2>
              </div>
              <LiveChat sessionId={streamId} isLoggedIn={isLoggedIn} />
            </section>
          )}

          {/* Related streams */}
          {related.length > 0 && (
            <section aria-label="More live streams">
              <h2 className="text-sm font-semibold text-white mb-3">More Live Streams</h2>
              <ul className="space-y-3" role="list">
                {related.map(s => (
                  <li key={s.id}>
                    <Link href={`/live/${s.id}`} className="flex items-center gap-3 group">
                      <div
                        className="w-16 h-10 rounded-lg shrink-0 overflow-hidden relative"
                        style={{ background: bg(s.id) }}
                      >
                        {s.thumbnail_url && (
                          <img src={s.thumbnail_url} alt="" className="w-full h-full object-cover" />
                        )}
                        <span className="absolute bottom-1 left-1 badge-live text-[9px] px-1.5 py-0.5">LIVE</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-white truncate group-hover:text-purple-300 transition-colors">
                          {s.title ?? 'Live stream'}
                        </p>
                        <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                          {(s as unknown as StreamDetail).users?.profiles?.display_name ?? '—'} · {s.viewer_count.toLocaleString()} viewers
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </main>
  )
}
