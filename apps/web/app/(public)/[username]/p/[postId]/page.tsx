import type { Metadata } from 'next'
import { notFound }        from 'next/navigation'
import { createClient }    from '@/lib/supabase/server'
import { StreamPlayer }    from '@/components/stream-player'
import { PostInteractions } from './post-interactions'
import { PostComments }    from './post-comments'

interface Props {
  params: Promise<{ username: string; postId: string }>
}

interface CommentProfile {
  user_id:      string
  display_name: string
  username:     string
  avatar_url:   string | null
}

interface CommentRow {
  id:         string
  body:       string
  is_pinned:  boolean
  created_at: string
  user_id:    string
  profiles:   CommentProfile | null
}

async function getPost(postId: string, username: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('posts')
    .select(`
      id, type, caption, hls_url, thumbnail_url, view_count, like_count, save_count,
      created_at, published_at, visibility,
      profiles:creator_id ( username, display_name, avatar_url, is_verified )
    `)
    .eq('id', postId)
    .eq('visibility', 'public')
    .eq('moderation_status', 'approved')
    .is('deleted_at', null)
    .single()

  if (!data) return null
  const p       = data as Record<string, unknown>
  const profile = (p.profiles as Record<string, unknown>) ?? {}
  if ((profile.username as string) !== username) return null
  return data
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username, postId } = await params
  const post                 = await getPost(postId, username)

  if (!post) return { title: 'Post not found' }

  const p           = post as Record<string, unknown>
  const profile     = (p.profiles as Record<string, unknown>) ?? {}
  const displayName = (profile.display_name as string) || username
  const caption     = (p.caption as string) ?? ''
  const thumbnail   = (p.thumbnail_url as string) ?? ''
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'
  const pageUrl     = `${siteUrl}/${username}/p/${postId}`
  const title       = caption ? `${caption.slice(0, 60)} — ${displayName}` : `${displayName} on liveguys`

  return {
    title,
    description: caption || `Watch ${displayName}'s content on liveguys`,
    openGraph: {
      type:        'video.other',
      url:         pageUrl,
      title,
      description: caption || `Watch ${displayName} on liveguys`,
      images:      thumbnail ? [{ url: thumbnail, width: 1280, height: 720, alt: caption || displayName }] : [],
      videos:      p.hls_url ? [{ url: p.hls_url as string, type: 'application/x-mpegURL' }] : [],
    },
    twitter: {
      card:        'player',
      title,
      description: caption || `Watch ${displayName} on liveguys`,
      images:      thumbnail ? [thumbnail] : [],
    },
    alternates: { canonical: pageUrl },
  }
}

export default async function PostPage({ params }: Props) {
  const { username, postId } = await params
  const post                 = await getPost(postId, username)

  if (!post) notFound()

  const supabase    = await createClient()
  const p           = post as Record<string, unknown>
  const profile     = (p.profiles as Record<string, unknown>) ?? {}
  const displayName = (profile.display_name as string) || username
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'

  // Auth state + initial like/save status
  const { data: { user } } = await supabase.auth.getUser()
  const isAuthenticated    = !!user

  const [likeRow, saveRow] = user
    ? await Promise.all([
        supabase.from('reactions').select('user_id').eq('user_id', user.id).eq('post_id', postId).eq('type', 'like').maybeSingle(),
        supabase.from('reactions').select('user_id').eq('user_id', user.id).eq('post_id', postId).eq('type', 'save').maybeSingle(),
      ])
    : [{ data: null }, { data: null }]

  const initialLiked = !!likeRow.data
  const initialSaved = !!saveRow.data

  // Initial comments (first 20, server-side)
  const { data: commentRows } = await supabase
    .from('comments')
    .select('id, body, is_pinned, created_at, user_id')
    .eq('post_id', postId)
    .is('deleted_at', null)
    .is('parent_id', null)
    .order('is_pinned', { ascending: false })
    .order('created_at',  { ascending: false })
    .limit(20)

  const commentUserIds = [...new Set((commentRows ?? []).map((r: { user_id: string }) => r.user_id))]
  const { data: commentProfiles } = commentUserIds.length > 0
    ? await supabase.from('profiles').select('user_id, display_name, username, avatar_url').in('user_id', commentUserIds)
    : { data: [] }

  const profMap: Record<string, CommentProfile> = {}
  for (const cp of (commentProfiles ?? []) as CommentProfile[]) profMap[cp.user_id] = cp

  const initialComments: CommentRow[] = (commentRows ?? []).map((r: { id: string; body: string; is_pinned: boolean; created_at: string; user_id: string }) => ({
    ...r,
    profiles: profMap[r.user_id] ?? null,
  }))
  const initialNextCursor = commentRows && commentRows.length === 20
    ? (commentRows[commentRows.length - 1] as { created_at: string }).created_at
    : null

  const jsonLd = {
    '@context':      'https://schema.org',
    '@type':          'VideoObject',
    name:             (p.caption as string) ?? `Post by ${displayName}`,
    description:      p.caption ?? undefined,
    thumbnailUrl:     p.thumbnail_url ?? undefined,
    contentUrl:       p.hls_url       ?? undefined,
    uploadDate:       p.published_at  ?? p.created_at,
    author: {
      '@type': 'Person',
      name:    displayName,
      url:     `${siteUrl}/${username}`,
    },
    interactionStatistic: [
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/WatchAction', userInteractionCount: p.view_count ?? 0 },
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction',  userInteractionCount: p.like_count ?? 0 },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="max-w-2xl mx-auto px-4 py-8">
        <nav aria-label="Breadcrumb" className="mb-6">
          <ol className="flex items-center gap-2 text-sm text-gray-400">
            <li><a href={`/${username}`} className="hover:text-white transition-colors">{displayName}</a></li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="text-gray-200">Post</li>
          </ol>
        </nav>

        {p.type === 'video' && p.hls_url != null ? (
          <div className="aspect-video rounded-xl overflow-hidden mb-6">
            <StreamPlayer
              streamId={postId}
              hlsUrl={p.hls_url as string}
              thumbnailUrl={(p.thumbnail_url as string) ?? undefined}
              title={(p.caption as string) ?? `Post by ${displayName}`}
              viewerCount={0}
              isLive={false}
            />
          </div>
        ) : p.thumbnail_url != null ? (
          <div className="aspect-video bg-gray-900 rounded-lg overflow-hidden mb-6">
            <img
              src={p.thumbnail_url as string}
              alt={(p.caption as string) || `Post by ${displayName}`}
              className="w-full h-full object-cover"
            />
          </div>
        ) : null}

        <div className="flex items-center gap-3 mb-4">
          {profile.avatar_url != null && (
            <img
              src={profile.avatar_url as string}
              alt={displayName}
              width={40}
              height={40}
              className="rounded-full w-10 h-10 object-cover"
            />
          )}
          <div>
            <a href={`/${username}`} className="font-semibold hover:underline">
              {displayName}
              {profile.is_verified != null && <span aria-label="Verified" className="ml-1 text-blue-400">✓</span>}
            </a>
            <p className="text-xs text-gray-400">@{username}</p>
          </div>
        </div>

        {p.caption != null && (
          <p className="text-gray-200 leading-relaxed mb-4">{p.caption as string}</p>
        )}

        {/* Interaction row: view count (static) + like + save */}
        <div className="flex items-center gap-6 mb-2">
          <dl className="flex gap-6 text-sm text-gray-400">
            <div>
              <dt className="sr-only">Views</dt>
              <dd><strong className="text-white">{(p.view_count as number) ?? 0}</strong> views</dd>
            </div>
          </dl>
          <PostInteractions
            postId={postId}
            initialLiked={initialLiked}
            initialSaved={initialSaved}
            initialLikeCount={(p.like_count as number) ?? 0}
            initialSaveCount={(p.save_count as number) ?? 0}
            isAuthenticated={isAuthenticated}
          />
        </div>

        {/* Comments section */}
        <PostComments
          postId={postId}
          initialComments={initialComments}
          initialNextCursor={initialNextCursor}
          isAuthenticated={isAuthenticated}
        />
      </main>
    </>
  )
}
