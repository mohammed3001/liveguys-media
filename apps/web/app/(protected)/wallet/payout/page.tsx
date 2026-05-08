'use client'

import { useState, useEffect } from 'react'
import { DollarSign, AlertCircle, Loader2, CheckCircle, ArrowLeft } from 'lucide-react'
import Link from 'next/link'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface WalletBalance {
  balance_credits: number
  balance_payable_usd: number
}

export default function PayoutRequestPage() {
  const [balance,  setBalance]  = useState<WalletBalance | null>(null)
  const [amount,   setAmount]   = useState('')
  const [method,   setMethod]   = useState<'bank_transfer' | 'usdt'>('bank_transfer')
  const [details,  setDetails]  = useState('')
  const [loading,  setLoading]  = useState(false)
  const [fetching, setFetching] = useState(true)
  const [sent,     setSent]     = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  useEffect(() => {
    fetch(`${API}/api/payments/wallet`, { credentials: 'include' })
      .then(r => r.json())
      .then((d: { data?: WalletBalance }) => {
        if (d.data) setBalance(d.data)
      })
      .catch(() => {})
      .finally(() => setFetching(false))
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const amt = Number(amount)
    if (!amt || amt <= 0) { setError('Enter a valid amount'); return }
    if (!details.trim()) { setError('Enter payout destination details'); return }
    if (balance && amt > balance.balance_payable_usd) {
      setError('Amount exceeds available earnings balance')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API}/api/payouts`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: amt, currency: 'USD', payout_method: method, payout_details: details }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { message?: string } }
        throw new Error(body.error?.message ?? `Error ${res.status}`)
      }
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit payout request')
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <main className="max-w-lg mx-auto px-4 pt-24 pb-16 text-center">
        <CheckCircle size={48} className="text-green-400 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-white mb-2">Payout Request Submitted</h1>
        <p className="text-gray-400 mb-8">Your request is under review. You&apos;ll be notified when it&apos;s processed (typically 1-3 business days).</p>
        <Link href="/wallet" className="btn-brand px-6 py-3">Back to Wallet</Link>
      </main>
    )
  }

  return (
    <main className="max-w-lg mx-auto px-4 pt-20 pb-16">
      <Link href="/wallet" className="inline-flex items-center gap-1.5 text-sm mb-6 transition-colors"
        style={{ color: 'var(--color-text-muted)' }}>
        <ArrowLeft size={16} /> Back to Wallet
      </Link>

      <h1 className="text-2xl font-bold text-white mb-1">Request Payout</h1>
      <p className="text-sm mb-8" style={{ color: 'var(--color-text-muted)' }}>
        Withdraw your earnings to your bank account or USDT wallet.
      </p>

      {/* Balance Card */}
      <div className="glass rounded-xl p-4 mb-6">
        {fetching ? (
          <div className="flex items-center gap-2 text-gray-400">
            <Loader2 size={16} className="animate-spin" /> Loading balance…
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs mb-0.5" style={{ color: 'var(--color-text-muted)' }}>Available Earnings</p>
              <p className="text-2xl font-bold text-white">
                ${(balance?.balance_payable_usd ?? 0).toFixed(2)}
              </p>
            </div>
            <DollarSign size={32} className="text-green-400 opacity-60" />
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Amount */}
        <div>
          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
            Amount (USD)
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-medium">$</span>
            <input
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              min="10"
              step="0.01"
              required
              placeholder="0.00"
              className="w-full pl-8 pr-4 py-3 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
              style={{ background: 'var(--color-glass-100)', border: '1px solid var(--color-glass-border)' }}
            />
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--color-text-muted)' }}>Minimum payout: $10.00</p>
        </div>

        {/* Method */}
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: 'var(--color-text-secondary)' }}>
            Payout Method
          </label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'bank_transfer' as const, label: 'Bank Transfer' },
              { id: 'usdt'          as const, label: 'USDT (TRC20)' },
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMethod(opt.id)}
                className="py-3 rounded-xl text-sm font-medium transition-all"
                style={{
                  background:  method === opt.id ? 'rgba(168,85,247,0.15)' : 'var(--color-glass-100)',
                  border:      `1px solid ${method === opt.id ? 'rgba(168,85,247,0.5)' : 'var(--color-glass-border)'}`,
                  color:       method === opt.id ? '#c084fc' : 'var(--color-text-secondary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Details */}
        <div>
          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
            {method === 'bank_transfer' ? 'Bank Details (IBAN / Account number + routing)' : 'USDT Wallet Address (TRC20)'}
          </label>
          <textarea
            value={details}
            onChange={e => setDetails(e.target.value)}
            required
            rows={3}
            placeholder={method === 'bank_transfer' ? 'Bank name, IBAN, account holder name…' : 'T…'}
            className="w-full px-4 py-3 rounded-xl text-white text-sm placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
            style={{ background: 'var(--color-glass-100)', border: '1px solid var(--color-glass-border)' }}
          />
        </div>

        {/* Warning */}
        <div className="flex gap-2 p-3 rounded-xl" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
          <AlertCircle size={16} className="text-yellow-400 shrink-0 mt-0.5" />
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            Payouts are reviewed within 1-3 business days. A small processing fee may apply. Ensure your details are correct — incorrect details delay processing.
          </p>
        </div>

        {error && (
          <p className="text-red-400 text-sm flex items-center gap-1.5">
            <AlertCircle size={14} /> {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || fetching}
          className="w-full py-3 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2"
          style={{
            background: !loading && !fetching ? 'linear-gradient(135deg, #a855f7, #ec4899)' : 'rgba(255,255,255,0.06)',
            color:      !loading && !fetching ? 'white' : 'rgba(255,255,255,0.3)',
          }}
        >
          {loading ? <><Loader2 size={14} className="animate-spin" /> Submitting…</> : 'Submit Payout Request'}
        </button>
      </form>
    </main>
  )
}
