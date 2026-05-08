import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { CheckCircle, Radio } from 'lucide-react'

interface Props {
  params: Promise<{ username: string }>
}

async function getProfile(username: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('profiles')
    .select(`
      user_id, username, display_name, bio, avatar_url, cover_url, is_verified,
      follower_count, following_count, post_count
    `)
    .eq('username', username)
    .single()
  return data
}

async function getIsLive(userId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('live_sessions')
    .select('id')
    .eq('creator_id', userId)
    .eq('status', 'live')
    .maybeSingle()
  return !!data
}

async function getPublicPosts(userId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('posts')
    .select('id, type, caption, thumbnail_url, view_count, like_count, published_at')
    .eq('creator_id', userId)
    .eq('visibility', 'public')
    .eq('moderation_status', 'approved')
    .is('deleted_at', null)
    .order('published_at', { ascending: false })
    .limit(24)
  return data ?? []
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params
  const profile = await getProfile(username)

  if (!profile) {
    return { title: 'User not found' }
  }

  const p = profile as Record<string, unknown>
  const displayName = (p.display_name as string) || (p.username as string)
  const bio         = (p.bio         as string) ?? ''
  const avatarUrl   = (p.avatar_url  as string) ?? ''
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'

  return {
    title:       displayName,
    description: bio || `Watch ${displayName}'s exclusive content and live streams on liveguys.`,
    openGraph: {
      type:       'profile',
      url:        `${siteUrl}/${username}`,
      title:      `${displayName} on liveguys`,
      description: bio || `Watch ${displayName}'s content on liveguys`,
      images:      avatarUrl ? [{ url: avatarUrl, width: 400, height: 400, alt: displayName }] : [],
      username,
    },
    twitter: {
      card:        'summary',
      title:       `${displayName} on liveguys`,
      description: bio || `Watch ${displayName} on liveguys`,
      images:      avatarUrl ? [avatarUrl] : [],
    },
    alternates: {
      canonical: `${siteUrl}/${username}`,
    },
  }
}

export default async function CreatorProfilePage({ params }: Props) {
  const { username } = await params
  const profile      = await getProfile(username)

  if (!profile) notFound()

  const p           = profile as Record<string, unknown>
  const userId      = p.user_id    as string
  const [posts, isLive] = await Promise.all([
    getPublicPosts(userId),
    getIsLive(userId),
  ])
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'
  const displayName = (p.display_name as string) || (p.username as string)

  const jsonLd = {
    '@context':   'https://schema.org',
    '@type':       'Person',
    name:          displayName,
    url:           `${siteUrl}/${username}`,
    image:         p.avatar_url ?? undefined,
    description:   p.bio        ?? undefined,
    identifier:    username,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="max-w-4xl mx-auto px-4 pb-24">
        {/* Cover image */}
        {p.cover_url != null ? (
          <div className="relative h-40 md:h-56 -mx-4 mb-0 overflow-hidden">
            <img
              src={p.cover_url as string}
              alt=""
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/60" />
          </div>
        ) : (
          <div
            className="relative h-32 -mx-4 mb-0"
            style={{ background: 'linear-gradient(135deg, #1a0a2e, #2d1b4e)' }}
          />
        )}

        {/* Profile header */}
        <header className="px-0 pt-0 pb-6 -mt-12 relative">
          <div className="flex items-end gap-4 mb-4">
            {/* Avatar */}
            {p.avatar_url != null ? (
              <img
                src={p.avatar_url as string}
                alt={displayName}
                width={88}
                height={88}
                className="rounded-full w-20 h-20 object-cover"
                style={{ outline: '4px solid var(--color-bg-base)' }}
              />
            ) : (
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold text-white ring-4 shrink-0"
                style={{
                  background: 'linear-gradient(135deg, #a855f7, #ec4899)',
                  outlineOffset: '2px',
                  outline: '4px solid var(--color-bg-base)',
                }}
              >
                {displayName?.[0]?.toUpperCase() ?? '?'}
              </div>
            )}
          </div>

          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-bold text-white truncate">{displayName}</h1>
                {p.is_verified === true && (
                  <CheckCircle size={18} className="text-blue-400 shrink-0" aria-label="Verified creator" />
                )}
                {isLive && (
                  <Link
                    href={`/live`}
                    className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full"
                    style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)' }}
                  >
                    <Radio size={10} /> LIVE NOW
                  </Link>
                )}
              </div>
              <p className="text-sm mb-3" style={{ color: 'var(--color-text-muted)' }}>@{username}</p>
              {p.bio != null && (
                <p className="text-sm mb-4 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {p.bio as string}
                </p>
              )}
              <div className="flex gap-6 text-sm" style={{ color: 'var(--color-text-muted)' }}>
                <span><strong className="text-white">{((p.follower_count  as number) ?? 0).toLocaleString()}</strong> followers</span>
                <span><strong className="text-white">{((p.following_count as number) ?? 0).toLocaleString()}</strong> following</span>
                <span><strong className="text-white">{((p.post_count      as number) ?? 0).toLocaleString()}</strong> posts</span>
              </div>
            </div>
          </div>
        </header>

        {posts.length > 0 && (
          <section aria-label="Posts">
            <h2 className="sr-only">Posts by {displayName}</h2>
            <ul className="grid grid-cols-3 gap-1" role="list">
              {(posts as Record<string, unknown>[]).map(post => (
                <li key={post.id as string}>
                  <Link
                    href={`/${username}/p/${post.id as string}`}
                    className="block aspect-square bg-gray-900 overflow-hidden group"
                    aria-label={`Post: ${(post.caption as string) || 'View post'}`}
                  >
                    {post.thumbnail_url ? (
                      <img
                        src={post.thumbnail_url as string}
                        alt=""
                        className="w-full h-full object-cover group-hover:opacity-80 transition-opacity"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--color-text-muted)' }}>
                        <span aria-hidden="true">▶</span>
                      </div>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {posts.length === 0 && (
          <p className="text-center py-12" style={{ color: 'var(--color-text-muted)' }}>No public posts yet.</p>
        )}
      </main>
    </>
  )
}
