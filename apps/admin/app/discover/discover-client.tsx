'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

async function getToken() {
  const { data: { session } } = await createClient().auth.getSession()
  return session?.access_token ?? null
}

// ─── Feature toggle for a creator ────────────────────────────────────────────

export function CreatorFeatureToggle({
  userId,
  isFeatured,
}: {
  userId: string
  isFeatured: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    const token = await getToken()
    if (!token) { setLoading(false); return }

    await fetch(`${API}/api/admin/discover/creators/${userId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_featured: !isFeatured }),
    })

    setLoading(false)
    router.refresh()
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
        isFeatured ? 'bg-purple-500' : 'bg-gray-600'
      }`}
      role="switch"
      aria-checked={isFeatured}
      aria-label={`${isFeatured ? 'Unfeature' : 'Feature'} creator`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          isFeatured ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

// ─── Feature toggle for a post ────────────────────────────────────────────────

export function PostFeatureToggle({
  postId,
  isFeatured,
}: {
  postId: string
  isFeatured: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    const token = await getToken()
    if (!token) { setLoading(false); return }

    await fetch(`${API}/api/admin/discover/posts/${postId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_featured: !isFeatured }),
    })

    setLoading(false)
    router.refresh()
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
        isFeatured ? 'bg-purple-500' : 'bg-gray-600'
      }`}
      role="switch"
      aria-checked={isFeatured}
      aria-label={`${isFeatured ? 'Unfeature' : 'Feature'} post`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          isFeatured ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  )
}
