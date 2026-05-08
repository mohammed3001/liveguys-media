import { createClient } from '@/lib/supabase/server'
import { Compass, Star, CheckCircle } from 'lucide-react'
import { CreatorFeatureToggle, PostFeatureToggle } from './discover-client'

interface CreatorRow {
  user_id:        string
  username:       string
  display_name:   string
  avatar_url:     string | null
  is_verified:    boolean
  follower_count: number
  is_featured:    boolean
}

interface PostRow {
  id:               string
  type:             string
  caption:          string | null
  thumbnail_url:    string | null
  view_count:       number
  like_count:       number
  engagement_score: number | null
  is_featured:      boolean
  moderation_status: string
  created_at:       string
  profiles: { username: string; display_name: string }[] | null
}

export default async function DiscoverPage() {
  const supabase = await createClient()

  const [
    { data: creators },
    { data: posts },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('user_id, username, display_name, avatar_url, is_verified, follower_count, is_featured')
      .eq('is_creator', true)
      .order('is_featured', { ascending: false })
      .order('follower_count', { ascending: false })
      .limit(100),
    supabase
      .from('posts')
      .select('id, type, caption, thumbnail_url, view_count, like_count, engagement_score, is_featured, moderation_status, created_at, profiles:creator_id(username, display_name)')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('is_featured', { ascending: false })
      .order('engagement_score', { ascending: false })
      .limit(100),
  ])

  const creatorRows  = (creators ?? []) as CreatorRow[]
  const postRows     = (posts    ?? []) as PostRow[]
  const featCreators = creatorRows.filter(c => c.is_featured).length
  const featPosts    = postRows.filter(p => p.is_featured).length

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Compass size={22} className="text-purple-400" />
          Discover Curation
        </h1>
        <p className="text-gray-400 mt-1 text-sm">
          Toggle featured creators and posts — changes appear on the Discover page within 60 seconds.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="glass-card p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">Featured Creators</p>
          <p className="text-3xl font-bold text-white mt-1">{featCreators}</p>
          <p className="text-xs text-gray-500 mt-1">of {creatorRows.length} total creators</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">Featured Posts</p>
          <p className="text-3xl font-bold text-white mt-1">{featPosts}</p>
          <p className="text-xs text-gray-500 mt-1">of {postRows.length} approved posts</p>
        </div>
      </div>

      {/* Featured Creators */}
      <div className="glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-white/5 flex items-center gap-2">
          <Star size={15} className="text-purple-400" />
          <h2 className="text-sm font-semibold text-white">Featured Creators</h2>
          <span className="ml-auto text-xs text-gray-500">{featCreators} featured</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/5 text-gray-500 text-xs uppercase tracking-wider">
                <th className="text-left px-5 py-3">Creator</th>
                <th className="text-right px-5 py-3">Followers</th>
                <th className="text-center px-5 py-3">Verified</th>
                <th className="text-center px-5 py-3">Featured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {creatorRows.map(c => (
                <tr key={c.user_id} className="hover:bg-white/5 transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {c.avatar_url ? (
                        <img
                          src={c.avatar_url}
                          alt={c.display_name}
                          className="w-8 h-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-purple-900/50 flex items-center justify-center text-xs text-purple-300 font-medium">
                          {c.display_name?.[0]?.toUpperCase() ?? '?'}
                        </div>
                      )}
                      <div>
                        <p className="text-white font-medium text-sm">{c.display_name}</p>
                        <p className="text-gray-500 text-xs">@{c.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right text-gray-300 tabular-nums">
                    {c.follower_count.toLocaleString()}
                  </td>
                  <td className="px-5 py-3 text-center">
                    {c.is_verified && <CheckCircle size={14} className="text-blue-400 inline" />}
                  </td>
                  <td className="px-5 py-3 text-center">
                    <CreatorFeatureToggle userId={c.user_id} isFeatured={c.is_featured} />
                  </td>
                </tr>
              ))}
              {creatorRows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-gray-500 text-sm">
                    No creators found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Featured Posts */}
      <div className="glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-white/5 flex items-center gap-2">
          <Star size={15} className="text-purple-400" />
          <h2 className="text-sm font-semibold text-white">Featured Posts</h2>
          <span className="ml-auto text-xs text-gray-500">{featPosts} featured</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/5 text-gray-500 text-xs uppercase tracking-wider">
                <th className="text-left px-5 py-3">Post</th>
                <th className="text-left px-5 py-3">Creator</th>
                <th className="text-right px-5 py-3">Views</th>
                <th className="text-right px-5 py-3">Likes</th>
                <th className="text-right px-5 py-3">Score</th>
                <th className="text-center px-5 py-3">Featured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {postRows.map(p => {
                const profile = (Array.isArray(p.profiles) ? p.profiles[0] : p.profiles) as { username: string; display_name: string } | null
                return (
                  <tr key={p.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        {p.thumbnail_url ? (
                          <img
                            src={p.thumbnail_url}
                            alt=""
                            className="w-10 h-10 rounded object-cover bg-gray-800"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-gray-800 flex items-center justify-center text-gray-600 text-xs uppercase">
                            {p.type}
                          </div>
                        )}
                        <div>
                          <p className="text-white text-sm truncate max-w-[160px]">
                            {p.caption ?? <span className="text-gray-600 italic">no caption</span>}
                          </p>
                          <p className="text-gray-500 text-xs uppercase">{p.type}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-gray-300 text-sm">
                      {profile ? (
                        <span>
                          <span className="text-white">{profile.display_name}</span>
                          <span className="text-gray-500 text-xs ml-1">@{profile.username}</span>
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-5 py-3 text-right text-gray-300 tabular-nums">
                      {p.view_count.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right text-gray-300 tabular-nums">
                      {p.like_count.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right text-gray-300 tabular-nums">
                      {p.engagement_score != null ? p.engagement_score.toFixed(1) : '—'}
                    </td>
                    <td className="px-5 py-3 text-center">
                      <PostFeatureToggle postId={p.id} isFeatured={p.is_featured} />
                    </td>
                  </tr>
                )
              })}
              {postRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-gray-500 text-sm">
                    No approved posts found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
