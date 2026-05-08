'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { Send, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

const API     = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'
const MAX_LEN = 1000

interface CommentProfile {
  user_id:      string
  display_name: string
  username:     string
  avatar_url:   string | null
}

interface CommentItem {
  id:         string
  body:       string
  is_pinned:  boolean
  created_at: string
  user_id:    string
  profiles:   CommentProfile | null
  _optimistic?: boolean
  _tempId?:     string
}

interface Props {
  postId:            string
  initialComments:   CommentItem[]
  initialNextCursor: string | null
  isAuthenticated:   boolean
}

async function getToken(): Promise<string | null> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token ?? null
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const m    = Math.floor(diff / 60000)
  if (m < 1)   return 'just now'
  if (m < 60)  return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24)  return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 7)   return `${d}d`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function PostComments({ postId, initialComments, initialNextCursor, isAuthenticated }: Props) {
  const [items,      setItems]      = useState<CommentItem[]>(initialComments)
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor)
  const [loadingMore, setLoadingMore] = useState(false)
  const [text,        setText]      = useState('')
  const [submitting,  setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const overLimit = text.length > MAX_LEN

  async function loadMore() {
    if (loadingMore || !nextCursor) return
    setLoadingMore(true)
    try {
      const res  = await fetch(`${API}/api/interactions/comments/${postId}?cursor=${encodeURIComponent(nextCursor)}&limit=20`)
      if (!res.ok) throw new Error(`${res.status}`)
      const body = await res.json() as { data?: { items: CommentItem[]; nextCursor: string | null } }
      const more = body.data?.items ?? []
      setItems(prev => {
        const ids = new Set(prev.map(c => c.id))
        return [...prev, ...more.filter(c => !ids.has(c.id))]
      })
      setNextCursor(body.data?.nextCursor ?? null)
    } catch { /* show nothing, user can retry */ }
    finally { setLoadingMore(false) }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || body.length > MAX_LEN || submitting) return
    setSubmitError(null)
    setSubmitting(true)

    const tempId: string = `_opt_${Date.now()}`
    const optimistic: CommentItem = {
      id:         tempId,
      body,
      is_pinned:  false,
      created_at: new Date().toISOString(),
      user_id:    '',
      profiles:   null,
      _optimistic: true,
      _tempId:    tempId,
    }

    setItems(prev => [optimistic, ...prev])
    setText('')

    try {
      const token = await getToken()
      const res   = await fetch(`${API}/api/posts/${postId}/comments`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body:    JSON.stringify({ body }),
      })
      if (res.status === 401) { setSubmitError('Sign in to comment'); setItems(prev => prev.filter(c => c._tempId !== tempId)); setText(body); return }
      if (!res.ok) throw new Error(`Error ${res.status}`)
      const data   = await res.json() as { data?: { id: string; body: string; created_at: string; user_id: string; profile?: CommentProfile } }
      const posted = data.data
      if (posted) {
        setItems(prev => prev.map(c =>
          c._tempId === tempId
            ? { id: posted.id, body: posted.body, is_pinned: false, created_at: posted.created_at, user_id: posted.user_id, profiles: posted.profile ?? null }
            : c
        ))
      } else {
        setItems(prev => prev.filter(c => c._tempId !== tempId))
      }
    } catch (err) {
      setItems(prev => prev.filter(c => c._tempId !== tempId))
      setText(body)
      setSubmitError(err instanceof Error ? err.message : 'Failed to post comment')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section aria-label="Comments" className="mt-8 border-t pt-6" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
      <h2 className="text-base font-semibold text-white mb-5">Comments</h2>

      {/* Submit form */}
      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="mb-6">
          <div className="relative">
            <textarea
              ref={inputRef}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Add a comment…"
              rows={2}
              aria-label="Comment text"
              className="w-full resize-none rounded-xl px-4 py-3 text-sm text-white placeholder-gray-600 focus:outline-none pr-12"
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.09)' }}
            />
            <button
              type="submit"
              disabled={!text.trim() || overLimit || submitting}
              aria-label="Post comment"
              className="absolute right-3 bottom-3 p-1.5 rounded-lg transition-colors disabled:opacity-30"
              style={{ background: 'rgba(168,85,247,0.2)', color: '#c084fc' }}
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            </button>
          </div>
          {overLimit && (
            <p className="text-red-400 text-xs mt-1" role="alert">
              {text.length} / {MAX_LEN} — too long
            </p>
          )}
          {submitError && (
            <p className="text-red-400 text-xs mt-1" role="alert">{submitError}</p>
          )}
        </form>
      ) : (
        <Link
          href={`/login?next=${encodeURIComponent(`/${postId}`)}`}
          className="block mb-6 text-center py-2.5 rounded-xl text-sm font-medium"
          style={{ background: 'rgba(168,85,247,0.12)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.25)' }}
        >
          Sign in to comment
        </Link>
      )}

      {/* Comment list */}
      {items.length === 0 ? (
        <p className="text-sm text-center py-6" style={{ color: 'var(--color-text-muted)' }}>
          No comments yet — be the first
        </p>
      ) : (
        <ul className="space-y-4" role="list">
          {items.map(comment => (
            <li
              key={comment._tempId ?? comment.id}
              className="flex gap-3"
              style={{ opacity: comment._optimistic ? 0.55 : 1 }}
            >
              {comment.profiles?.avatar_url ? (
                <img
                  src={comment.profiles.avatar_url}
                  alt={comment.profiles.display_name}
                  width={32}
                  height={32}
                  className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5"
                  style={{ background: 'linear-gradient(135deg,#a855f7,#ec4899)' }}
                >
                  {(comment.profiles?.display_name?.[0] ?? '?').toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-xs font-semibold" style={{ color: 'var(--color-brand-purple)' }}>
                    @{comment.profiles?.username ?? 'user'}
                  </span>
                  {comment.is_pinned && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(168,85,247,0.12)', color: '#c084fc' }}>
                      pinned
                    </span>
                  )}
                  {comment._optimistic && (
                    <Loader2 size={10} className="animate-spin" style={{ color: 'var(--color-text-muted)' }} />
                  )}
                  <span className="text-[11px] ml-auto shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                    {timeAgo(comment.created_at)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-primary)' }}>
                  {comment.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Load more */}
      {nextCursor && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            style={{ color: 'var(--color-brand-purple)', background: 'rgba(168,85,247,0.1)' }}
          >
            {loadingMore ? <span className="flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Loading…</span> : 'Load more comments'}
          </button>
        </div>
      )}
    </section>
  )
}
