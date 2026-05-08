import { createClient } from '@/lib/supabase/server'
import {
  VideoIcon, ImageIcon, AlignLeftIcon, EyeIcon, EyeOffIcon,
  LockIcon, CheckCircleIcon, ClockIcon, AlertTriangleIcon, XCircleIcon,
  TrashIcon, HeartIcon, MessageCircleIcon,
} from 'lucide-react'
import { PostActionForm } from './post-action-form'

interface PostRow {
  id: string
  type: 'video' | 'image' | 'text'
  visibility: 'public' | 'subscribers' | 'ppv'
  caption: string | null
  moderation_status: 'pending' | 'approved' | 'rejected' | 'manual_review'
  like_count: number
  comment_count: number
  view_count: number
  deleted_at: string | null
  created_at: string
  creator_id: string
  users: { profiles: { display_name: string; username: string } | null } | null
}

const TYPE_ICON: Record<string, React.ReactNode> = {
  video: <VideoIcon className="w-3.5 h-3.5" />,
  image: <ImageIcon className="w-3.5 h-3.5" />,
  text:  <AlignLeftIcon className="w-3.5 h-3.5" />,
}

const VISIBILITY_BADGE: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
  public:      { label: 'Public',      cls: 'bg-green-900/50 text-green-400',  icon: <EyeIcon className="w-3 h-3" /> },
  subscribers: { label: 'Subscribers', cls: 'bg-indigo-900/50 text-indigo-400', icon: <LockIcon className="w-3 h-3" /> },
  ppv:         { label: 'PPV',         cls: 'bg-yellow-900/50 text-yellow-400', icon: <LockIcon className="w-3 h-3" /> },
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending:       { label: 'Pending',       cls: 'bg-yellow-900/50 text-yellow-400' },
  approved:      { label: 'Approved',      cls: 'bg-green-900/50 text-green-400' },
  rejected:      { label: 'Hidden',        cls: 'bg-red-900/50 text-red-400' },
  manual_review: { label: 'Manual Review', cls: 'bg-orange-900/50 text-orange-400' },
}

export default async function ContentPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string
    visibility?: string
    status?: string
    deleted?: string
    q?: string
    page?: string
  }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 30
  const offset = (page - 1) * limit
  const q      = params.q?.trim() ?? ''

  const supabase = await createClient()

  // ── Aggregate stats ───────────────────────────────────────────────────────
  const [
    { count: totalPosts },
    { count: pendingReview },
    { count: hiddenPosts },
    { count: deletedPosts },
  ] = await Promise.all([
    supabase.from('posts').select('*', { count: 'exact', head: true }),
    supabase.from('posts').select('*', { count: 'exact', head: true }).eq('moderation_status', 'pending').is('deleted_at', null),
    supabase.from('posts').select('*', { count: 'exact', head: true }).eq('moderation_status', 'rejected').is('deleted_at', null),
    supabase.from('posts').select('*', { count: 'exact', head: true }).not('deleted_at', 'is', null),
  ])

  // ── Post list ─────────────────────────────────────────────────────────────
  let query = supabase
    .from('posts')
    .select(
      `id, type, visibility, caption, moderation_status,
       like_count, comment_count, view_count, deleted_at, created_at, creator_id,
       users!creator_id(profiles(display_name, username))`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.type)       query = query.eq('type', params.type)
  if (params.visibility) query = query.eq('visibility', params.visibility)
  if (params.status)     query = query.eq('moderation_status', params.status)
  if (params.deleted === '1') query = query.not('deleted_at', 'is', null)
  else                        query = query.is('deleted_at', null)
  if (q)                 query = query.ilike('caption', `%${q}%`)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as PostRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Content</h1>
        <p className="text-gray-400 mt-1 text-sm">Manage posts, moderation status, and visibility</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Posts',     value: (totalPosts  ?? 0).toLocaleString(), cls: '', icon: <VideoIcon className="w-5 h-5 text-indigo-400" /> },
          { label: 'Pending Review',  value: (pendingReview ?? 0).toLocaleString(), cls: (pendingReview ?? 0) > 0 ? 'border-yellow-800/50' : '', icon: <ClockIcon className="w-5 h-5 text-yellow-400" /> },
          { label: 'Hidden Posts',    value: (hiddenPosts ?? 0).toLocaleString(), cls: (hiddenPosts ?? 0) > 0 ? 'border-red-900/40' : '', icon: <EyeOffIcon className="w-5 h-5 text-red-400" /> },
          { label: 'Deleted Posts',   value: (deletedPosts ?? 0).toLocaleString(), cls: '', icon: <TrashIcon className="w-5 h-5 text-gray-400" /> },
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
        <input
          name="q" type="search" defaultValue={q}
          placeholder="Search captions…"
          className="input-glass w-52"
        />
        <select name="type" defaultValue={params.type ?? ''}
          className="input-glass">
          <option value="">All types</option>
          {['video', 'image', 'text'].map(t => (
            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
          ))}
        </select>
        <select name="visibility" defaultValue={params.visibility ?? ''}
          className="input-glass">
          <option value="">All visibility</option>
          {['public', 'subscribers', 'ppv'].map(v => (
            <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
          ))}
        </select>
        <select name="status" defaultValue={params.status ?? ''}
          className="input-glass">
          <option value="">All statuses</option>
          {['pending', 'approved', 'rejected', 'manual_review'].map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 input-glass text-gray-300 text-sm rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" name="deleted" value="1" defaultChecked={params.deleted === '1'} className="accent-red-500" />
          Deleted only
        </label>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/content" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[1000px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Post</th>
              <th className="text-left px-5 py-3">Creator</th>
              <th className="text-left px-5 py-3">Type</th>
              <th className="text-left px-5 py-3">Visibility</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-right px-5 py-3">Views</th>
              <th className="text-right px-5 py-3">Likes</th>
              <th className="text-right px-5 py-3">Comments</th>
              <th className="text-left px-5 py-3">Posted</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(post => {
              const statusBadge     = STATUS_BADGE[post.moderation_status] ?? STATUS_BADGE.pending
              const visibilityBadge = VISIBILITY_BADGE[post.visibility]     ?? VISIBILITY_BADGE.public
              const isDeleted       = post.deleted_at !== null

              return (
                <tr key={post.id} className={` ${isDeleted ? 'opacity-50' : ''}`}>
                  <td className="px-5 py-3 max-w-xs">
                    <div className="flex items-start gap-2">
                      {isDeleted && <TrashIcon className="w-3 h-3 text-red-500 shrink-0 mt-0.5" />}
                      <p className="text-gray-300 text-xs truncate">
                        {post.caption ? post.caption.slice(0, 80) + (post.caption.length > 80 ? '…' : '') : <span className="text-gray-600 italic">No caption</span>}
                      </p>
                    </div>
                    <p className="text-gray-600 text-[10px] font-mono mt-0.5">{post.id.slice(0, 8)}…</p>
                  </td>

                  <td className="px-5 py-3">
                    <div className="text-white text-xs font-medium">{post.users?.profiles?.display_name ?? '—'}</div>
                    <div className="text-gray-500 text-[10px]">@{post.users?.profiles?.username ?? '—'}</div>
                  </td>

                  <td className="px-5 py-3">
                    <span className="flex items-center gap-1 text-gray-400 text-xs">
                      {TYPE_ICON[post.type]}
                      {post.type}
                    </span>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium w-fit ${visibilityBadge.cls}`}>
                      {visibilityBadge.icon}
                      {visibilityBadge.label}
                    </span>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
                  </td>

                  <td className="px-5 py-3 text-right text-gray-400 text-xs font-mono">
                    {post.view_count.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-pink-400 text-xs font-mono">
                    {post.like_count.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-blue-400 text-xs font-mono">
                    {post.comment_count.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(post.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <PostActionForm
                      postId={post.id}
                      currentStatus={post.moderation_status}
                      isDeleted={isDeleted}
                    />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="px-5 py-10 text-center text-gray-500">No posts found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} posts)</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Previous
              </a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
