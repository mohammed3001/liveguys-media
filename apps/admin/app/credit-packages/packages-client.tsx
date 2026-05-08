'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PlusIcon, PencilIcon } from 'lucide-react'

interface CreditPackage {
  id: string
  name: string
  credits: number
  price_usd: number
  currency: string
  gateway_product_id: string | null
  is_active: boolean
  sort_order: number
  created_at: string
}

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

async function getToken() {
  const { data: { session } } = await createClient().auth.getSession()
  return session?.access_token ?? null
}

// ─── Active toggle ────────────────────────────────────────────────────────────

export function PackageToggle({ pkg }: { pkg: CreditPackage }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    const token = await getToken()
    if (!token) { setLoading(false); return }
    const action = pkg.is_active ? 'deactivate' : 'activate'
    await fetch(`${API}/api/admin/credit-packages/${pkg.id}/${action}`, {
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
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${pkg.is_active ? 'bg-green-500' : 'bg-gray-600'}`}
      role="switch"
      aria-checked={pkg.is_active}
      aria-label={`${pkg.is_active ? 'Deactivate' : 'Activate'} ${pkg.name}`}
    >
      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${pkg.is_active ? 'translate-x-4' : 'translate-x-0'}`} />
    </button>
  )
}

// ─── Create / Edit modal ──────────────────────────────────────────────────────

function PackageFormModal({ pkg, onClose }: { pkg?: CreditPackage; onClose: () => void }) {
  const router = useRouter()
  const isEdit = Boolean(pkg)

  const [name,      setName]      = useState(pkg?.name ?? '')
  const [credits,   setCredits]   = useState(String(pkg?.credits ?? ''))
  const [priceUsd,  setPriceUsd]  = useState(String(pkg?.price_usd ?? ''))
  const [currency,  setCurrency]  = useState(pkg?.currency ?? 'USD')
  const [gwId,      setGwId]      = useState(pkg?.gateway_product_id ?? '')
  const [sortOrder, setSortOrder] = useState(String(pkg?.sort_order ?? '0'))
  const [loading,   setLoading]   = useState(false)
  const [error,     setError]     = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError('')
    const token = await getToken()
    if (!token) { setError('Not authenticated'); setLoading(false); return }

    const body = {
      name,
      credits:    Number(credits),
      price_usd:  Number(priceUsd),
      currency,
      sort_order: Number(sortOrder),
      ...(gwId ? { gateway_product_id: gwId } : {}),
    }

    const url    = isEdit ? `${API}/api/admin/credit-packages/${pkg!.id}` : `${API}/api/admin/credit-packages`
    const method = isEdit ? 'PATCH' : 'POST'

    const res  = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (!res.ok) { setError(json.error?.message ?? 'Request failed'); setLoading(false); return }

    setLoading(false); onClose(); router.refresh()
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-md shadow-2xl">
        <h3 className="text-white font-semibold mb-4">{isEdit ? 'Edit Package' : 'Create Package'}</h3>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-gray-400 text-xs mb-1 block">Package name</label>
            <input value={name} onChange={e => setName(e.target.value)} required
              placeholder="e.g. Starter Pack"
              className="w-full input-glass" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Credits</label>
              <input value={credits} onChange={e => setCredits(e.target.value)} type="number" min={1} required
                className="w-full input-glass" />
            </div>
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Price (USD)</label>
              <input value={priceUsd} onChange={e => setPriceUsd(e.target.value)} type="number" min={0.01} step={0.01} required
                className="w-full input-glass" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Currency</label>
              <input value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} maxLength={3} required
                className="w-full input-glass" />
            </div>
            <div>
              <label className="text-gray-400 text-xs mb-1 block">Sort order</label>
              <input value={sortOrder} onChange={e => setSortOrder(e.target.value)} type="number" min={0}
                className="w-full input-glass" />
            </div>
          </div>
          <div>
            <label className="text-gray-400 text-xs mb-1 block">Gateway product ID (optional)</label>
            <input value={gwId} onChange={e => setGwId(e.target.value)}
              placeholder="Stripe price_xxx or CCBill product ID"
              className="w-full input-glass" />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={loading}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white text-sm py-2 rounded-lg font-medium transition-colors disabled:opacity-50">
              {loading ? 'Saving…' : isEdit ? 'Save changes' : 'Create package'}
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

export function PackageEditButton({ pkg }: { pkg: CreditPackage }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className="text-gray-500 hover:text-indigo-400 transition-colors" aria-label={`Edit ${pkg.name}`}>
        <PencilIcon className="w-3.5 h-3.5" />
      </button>
      {open && <PackageFormModal pkg={pkg} onClose={() => setOpen(false)} />}
    </>
  )
}

export function PackageCreateButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}
        className="flex items-center gap-2 btn-primary text-sm px-4 py-2">
        <PlusIcon className="w-4 h-4" />
        Add Package
      </button>
      {open && <PackageFormModal onClose={() => setOpen(false)} />}
    </>
  )
}
