'use client'

import { useState, useEffect } from 'react'
import { CreditCard, Coins, ChevronRight, Loader2 } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface CreditPackage {
  id: string
  name: string
  credits: number
  price_usd: number
  bonus_pct: number
  is_featured: boolean
  sort_order?: number
}

const DEFAULT_PACKAGES: CreditPackage[] = [
  { id: 'pkg_100',  name: 'Starter',  credits: 100,  price_usd: 1.00,  bonus_pct: 0,  is_featured: false },
  { id: 'pkg_500',  name: 'Popular',  credits: 550,  price_usd: 5.00,  bonus_pct: 10, is_featured: true  },
  { id: 'pkg_1000', name: 'Pro',      credits: 1150, price_usd: 10.00, bonus_pct: 15, is_featured: false },
  { id: 'pkg_5000', name: 'VIP',      credits: 6000, price_usd: 50.00, bonus_pct: 20, is_featured: false },
]

export default function WalletTopupPage() {
  const [packages,  setPackages]  = useState<CreditPackage[]>(DEFAULT_PACKAGES)
  const [selected,  setSelected]  = useState<CreditPackage | null>(null)
  const [loading,   setLoading]   = useState(false)
  const [error,     setError]     = useState<string | null>(null)

  useEffect(() => {
    fetch(`${API}/api/payments/packages`)
      .then(r => r.json())
      .then((d: { data?: CreditPackage[] }) => {
        if (d.data && d.data.length > 0) setPackages(d.data)
      })
      .catch(() => {})
  }, [])

  async function handleCheckout() {
    if (!selected) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API}/api/payments/initiate`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          operationType: 'topup',
          amount:        selected.price_usd,
          currency:      'USD',
          metadata:      { packageId: selected.id, credits: selected.credits },
          redirectUrl:   `${window.location.origin}/wallet/topup/success`,
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { message?: string } }
        throw new Error(body.error?.message ?? `Server error ${res.status}`)
      }
      const data = await res.json() as { data?: { checkoutUrl?: string } }
      const url  = data.data?.checkoutUrl
      if (url) { window.location.href = url; return }
      throw new Error('No checkout URL returned')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setLoading(false)
    }
  }

  return (
    <main className="max-w-xl mx-auto px-4 py-10 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Coins size={22} className="text-yellow-400" />
          Top Up Credits
        </h1>
        <p className="text-sm text-gray-400 mt-1">
          Credits are used for gifts, subscriptions, and PPV content.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {packages.map(pkg => {
          const isSelected = selected?.id === pkg.id
          return (
            <button
              key={pkg.id}
              type="button"
              onClick={() => setSelected(pkg)}
              className="relative text-left rounded-2xl p-4 border transition-all"
              style={{
                background:   isSelected ? 'rgba(168,85,247,0.12)' : 'rgba(255,255,255,0.03)',
                borderColor:  isSelected ? 'rgba(168,85,247,0.6)'  : 'rgba(255,255,255,0.07)',
              }}
            >
              {pkg.is_featured && (
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[10px] font-semibold bg-purple-600 text-white px-2 py-0.5 rounded-full">
                  Most Popular
                </span>
              )}
              <div className="text-2xl font-bold text-white">{pkg.credits.toLocaleString()}</div>
              <div className="text-xs text-gray-400 mt-0.5">credits</div>
              {pkg.bonus_pct > 0 && (
                <div className="text-xs text-green-400 mt-1">+{pkg.bonus_pct}% bonus</div>
              )}
              <div className="mt-3 text-base font-semibold text-purple-300">
                ${pkg.price_usd.toFixed(2)}
              </div>
              <div className="text-[10px] text-gray-500 mt-0.5">{pkg.name}</div>
            </button>
          )
        })}
      </div>

      {error && (
        <div className="glass rounded-xl p-4 text-red-400 text-sm" role="alert">{error}</div>
      )}

      <div className="glass rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-400">Selected package</span>
          <span className="text-white font-medium">
            {selected ? `${selected.credits.toLocaleString()} credits` : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-400">Total</span>
          <span className="text-white font-bold text-lg">
            {selected ? `$${selected.price_usd.toFixed(2)}` : '—'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCheckout}
          disabled={!selected || loading}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold transition-all"
          style={{
            background: selected && !loading
              ? 'linear-gradient(135deg, #a855f7, #ec4899)'
              : 'rgba(255,255,255,0.06)',
            color: selected && !loading ? 'white' : 'rgba(255,255,255,0.3)',
            cursor: !selected || loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? (
            <><Loader2 size={15} className="animate-spin" /> Processing…</>
          ) : (
            <><CreditCard size={15} /> Continue to payment <ChevronRight size={14} /></>
          )}
        </button>

        <p className="text-[11px] text-gray-600 text-center">
          Payments are processed securely. Credits are non-refundable.
        </p>
      </div>

      <div className="text-xs text-gray-600 space-y-1">
        <p>• 1 credit ≈ $0.01 USD</p>
        <p>• Credits never expire</p>
        <p>• Use credits for gifts, PPV content, and subscriptions</p>
      </div>
    </main>
  )
}
