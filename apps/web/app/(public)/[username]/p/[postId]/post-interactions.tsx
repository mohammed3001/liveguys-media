'use client'

import { useState } from 'react'
import { Heart, Bookmark, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface Props {
  postId:           string
  initialLiked:     boolean
  initialSaved:     boolean
  initialLikeCount: number
  initialSaveCount: number
  isAuthenticated:  boolean
}

async function getToken(): Promise<string | null> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token ?? null
}

export function PostInteractions({
  postId,
  initialLiked,
  initialSaved,
  initialLikeCount,
  initialSaveCount,
  isAuthenticated,
}: Props) {
  const [liked,     setLiked]     = useState(initialLiked)
  const [saved,     setSaved]     = useState(initialSaved)
  const [likeCount, setLikeCount] = useState(initialLikeCount)
  const [saveCount, setSaveCount] = useState(initialSaveCount)
  const [liking,    setLiking]    = useState(false)
  const [saving,    setSaving]    = useState(false)

  async function handleLike() {
    if (!isAuthenticated) { window.location.href = `/login?next=/${encodeURIComponent(postId)}`; return }
    if (liking) return

    // Optimistic
    const prevLiked = liked
    const prevCount = likeCount
    setLiked(!liked)
    setLikeCount(c => c + (liked ? -1 : 1))
    setLiking(true)

    try {
      const token = await getToken()
      const res   = await fetch(`${API}/api/interactions/like/${postId}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
      if (!res.ok) throw new Error(`${res.status}`)
      const body = await res.json() as { data?: { liked: boolean; like_count: number } }
      if (body.data) {
        setLiked(body.data.liked)
        setLikeCount(body.data.like_count)
      }
    } catch {
      // Rollback
      setLiked(prevLiked)
      setLikeCount(prevCount)
    } finally {
      setLiking(false)
    }
  }

  async function handleSave() {
    if (!isAuthenticated) { window.location.href = `/login?next=/${encodeURIComponent(postId)}`; return }
    if (saving) return

    const prevSaved = saved
    const prevCount = saveCount
    setSaved(!saved)
    setSaveCount(c => c + (saved ? -1 : 1))
    setSaving(true)

    try {
      const token = await getToken()
      const res   = await fetch(`${API}/api/interactions/save/${postId}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
      if (!res.ok) throw new Error(`${res.status}`)
      const body = await res.json() as { data?: { saved: boolean; save_count: number } }
      if (body.data) {
        setSaved(body.data.saved)
        setSaveCount(body.data.save_count)
      }
    } catch {
      setSaved(prevSaved)
      setSaveCount(prevCount)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={handleLike}
        disabled={liking}
        aria-label={liked ? 'Unlike post' : 'Like post'}
        aria-pressed={liked}
        className="flex items-center gap-1.5 text-sm font-medium transition-colors disabled:opacity-50"
        style={{ color: liked ? '#f87171' : 'var(--color-text-secondary)' }}
      >
        {liking
          ? <Loader2 size={18} className="animate-spin" />
          : <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
        }
        <span>{likeCount.toLocaleString()}</span>
      </button>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        aria-label={saved ? 'Remove from saved' : 'Save post'}
        aria-pressed={saved}
        className="flex items-center gap-1.5 text-sm font-medium transition-colors disabled:opacity-50"
        style={{ color: saved ? '#c084fc' : 'var(--color-text-secondary)' }}
      >
        {saving
          ? <Loader2 size={18} className="animate-spin" />
          : <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
        }
        <span>{saveCount.toLocaleString()}</span>
      </button>
    </div>
  )
}
