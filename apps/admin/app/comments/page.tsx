import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { MessageCircleIcon, TrashIcon } from 'lucide-react'
import { CommentActionForm } from './comment-action-form'

interface CommentRow {
  id: string
  body: string
  deleted_at: string | null
  created_at: string
  post_id: string
  user_id: string
  users: { profiles: { display_name: string; username: string } | null } | null
  posts: { caption: string | null; type: string } | null
}

export default async function CommentsPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string; q?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 40
  const offset = (page - 1) * limit
  const q      = params.q?.trim() ?? ''

  const supabase = await createClient()

  const [
    { count: totalComments },
    { count: deletedComments },
  ] = await Promise.all([
    supabase.from('comments').select('*', { count: 'exact', head: true }),
    supabase.from('comments').select('*', { count: 'exact', head: true }).not('deleted_at', 'is', null),
  ])

  let query = supabase
    .from('comments')
    .select(
      `id, body, deleted_at, created_at, post_id, user_id,
       users!user_id(profiles(display_name, username)),
       posts!post_id(caption, type)`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.deleted === '1') query = query.not('deleted_at', 'is', null)
  else                        query = query.is('deleted_at', null)
  if (q)                      query = query.ilike('body', `%${q}%`)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as CommentRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Comments</h1>
        <p className="text-gray-400 mt-1 text-sm">Review and moderate user comments</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 max-w-md">
        {[
          { label: 'Total Comments',   value: (totalComments  ?? 0).toLocaleString(), icon: <MessageCircleIcon className="w-5 h-5 text-blue-400" /> },
          { label: 'Deleted Comments', value: (deletedComments ?? 0).toLocaleString(), icon: <TrashIcon className="w-5 h-5 text-red-400" /> },
        ].map(s => (
          <div key={s.label} className="glass-card p-4 flex items-center gap-4">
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
          placeholder="Search comment text…"
          className="input-glass w-64"
        />
        <label className="flex items-center gap-2 input-glass text-gray-300 text-sm rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" name="deleted" value="1" defaultChecked={params.deleted === '1'} className="accent-red-500" />
          Deleted only
        </label>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/comments" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Comment</th>
              <th className="text-left px-5 py-3">User</th>
              <th className="text-left px-5 py-3">Post</th>
              <th className="text-left px-5 py-3">Posted</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(comment => {
              const isDeleted = comment.deleted_at !== null
              return (
                <tr key={comment.id} className={` ${isDeleted ? 'opacity-50' : ''}`}>
                  <td className="px-5 py-3 max-w-xs">
                    <p className="text-gray-300 text-xs">
                      {comment.body.length > 120
                        ? comment.body.slice(0, 120) + '…'
                        : comment.body}
                    </p>
                  </td>

                  <td className="px-5 py-3">
                    <div className="text-white text-xs font-medium">{comment.users?.profiles?.display_name ?? '—'}</div>
                    <div className="text-gray-500 text-[10px]">@{comment.users?.profiles?.username ?? '—'}</div>
                  </td>

                  <td className="px-5 py-3 max-w-[160px]">
                    <Link href={`/content?q=${encodeURIComponent(comment.posts?.caption?.slice(0, 20) ?? '')}`}
                      className="text-indigo-400 hover:text-indigo-300 text-xs truncate block transition-colors">
                      {comment.posts?.caption
                        ? comment.posts.caption.slice(0, 40) + (comment.posts.caption.length > 40 ? '…' : '')
                        : <span className="text-gray-600 italic">[{comment.posts?.type ?? 'post'}]</span>}
                    </Link>
                    <p className="text-gray-600 text-[10px] font-mono">{comment.post_id.slice(0, 8)}…</p>
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(comment.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3">
                    {isDeleted
                      ? <span className="text-xs text-red-400 flex items-center gap-1"><TrashIcon className="w-3 h-3" />Deleted</span>
                      : <span className="text-xs text-green-400">Active</span>}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <CommentActionForm commentId={comment.id} isDeleted={isDeleted} />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-gray-500">No comments found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} comments)</span>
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
