'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PlusIcon, PencilIcon } from 'lucide-react'

interface Gift {
  id: string
  name: string
  slug: string
  icon_url: string | null
  credits_cost: number
  creator_credit_pct: number
  is_active: boolean
  sort_order: number
  created_at: string
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

async function getToken() {
  const { data: { session } } = await createClient().auth.getSession()
  return session?.access_token ?? null
}

// ─── Toggle active/inactive ───────────────────────────────────────────────────

export function GiftToggle({ gift }: { gift: Gift }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    const token = await getToken()
    if (!token) { setLoading(false); return }
    const action = gift.is_active ? 'deactivate' : 'activate'
    await fetch(`${API}/api/admin/gifts/${gift.id}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    setLoading(false)
    router.refresh()
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
        gift.is_active ? 'bg-green-500' : 'bg-gray-600'
      }`}
      role="switch"
      aria-checked={gift.is_active}
      aria-label={`${gift.is_active ? 'Deactivate' : 'Activate'} ${gift.name}`}
    >
      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${gift.is_active ? 'translate-x-4' : 'translate-x-0'}`} />
    </button>
  )
}

// ─── Create / Edit form modal ─────────────────────────────────────────────────

interface GiftFormProps {
  gift?: Gift
  onClose: () => void
}

function GiftFormModal({ gift, onClose }: GiftFormProps) {
  const router = useRouter()
  const isEdit = Boolean(gift)

  const [name,              setName]             = useState(gift?.name ?? '')
  const [slug,              setSlug]             = useState(gift?.slug ?? '')
  const [iconUrl,           setIconUrl]          = useState(gift?.icon_url ?? '')
  const [creditsCost,       setCreditsCost]      = useState(String(gift?.credits_cost ?? ''))
  const [creatorPct,        setCreatorPct]       = useState(String(gift?.creator_credit_pct ?? '80'))
  const [sortOrder,         setSortOrder]        = useState(String(gift?.sort_order ?? '0'))
  const [loading,           setLoading]          = useState(false)
  const [error,             setError]            = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError('')
    const token = await getToken()
    if (!token) { setError('Not authenticated'); setLoading(false); return }

    const body = {
      name,
      slug,
      credits_cost:       Number(creditsCost),
      creator_credit_pct: Number(creatorPct),
      sort_order:         Number(sortOrder),
      ...(iconUrl ? { icon_url: iconUrl } : {}),
    }

    const url    = isEdit ? `${API}/api/admin/gifts/${gift!.id}` : `${API}/api/admin/gifts`
    const method = isEdit ? 'PATCH' : 'POST'

    const res  = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

    setLoading(false)
    onClose()
    router.refresh()
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-md shadow-2xl">
        <h3 className="text-white font-semibold mb-4">{isEdit ? 'Edit Gift' : 'Create Gift'}</h3>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Name</label>
              <input value={name} onChange={e => setName(e.target.value)} required
                className="w-full input-glass" />
            </div>
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Slug</label>
              <input value={slug} onChange={e => setSlug(e.target.value)} required pattern="[a-z0-9-]+"
                placeholder="e.g. super-star"
                className="w-full input-glass" />
            </div>
          </div>
          <div>
            <label className="text-gray-400 text-xs mb-1 block">Icon URL (optional)</label>
            <input value={iconUrl} onChange={e => setIconUrl(e.target.value)} type="url"
              className="w-full input-glass" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Credits cost</label>
              <input value={creditsCost} onChange={e => setCreditsCost(e.target.value)} type="number" min={1} required
                className="w-full input-glass" />
            </div>
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Creator % cut</label>
              <input value={creatorPct} onChange={e => setCreatorPct(e.target.value)} type="number" min={0} max={100} step={0.01} required
                className="w-full input-glass" />
            </div>
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Sort order</label>
              <input value={sortOrder} onChange={e => setSortOrder(e.target.value)} type="number" min={0}
                className="w-full input-glass" />
            </div>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={loading}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white text-sm py-2 rounded-lg font-medium transition-colors disabled:opacity-50">
              {loading ? 'Saving…' : isEdit ? 'Save changes' : 'Create gift'}
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm py-2 rounded-lg transition-colors">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Edit button (per-row) ────────────────────────────────────────────────────

export function GiftEditButton({ gift }: { gift: Gift }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}
        className="text-gray-500 hover:text-indigo-400 transition-colors"
        aria-label={`Edit ${gift.name}`}>
        <PencilIcon className="w-3.5 h-3.5" />
      </button>
      {open && <GiftFormModal gift={gift} onClose={() => setOpen(false)} />}
    </>
  )
}

// ─── Create button (top-level) ────────────────────────────────────────────────

export function GiftCreateButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}
        className="flex items-center gap-2 btn-primary text-sm px-4 py-2">
        <PlusIcon className="w-4 h-4" />
        Add Gift
      </button>
      {open && <GiftFormModal onClose={() => setOpen(false)} />}
    </>
  )
}
