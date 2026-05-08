'use client'

import { Suspense, useState, useEffect, useCallback } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle2, XCircle, Clock, Loader2, RefreshCw, Coins, ArrowLeft, Home } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'
const POLL_INTERVAL_MS = 3000
const MAX_POLLS = 40   // 2 minutes max

interface Transaction {
  id:             string
  operation_type: string
  amount:         number
  currency:       string
  status:         'pending' | 'processing' | 'completed' | 'failed' | 'refunded' | 'disputed'
  gateway_code:   string
  gateway_ref:    string | null
  metadata:       Record<string, unknown>
  created_at:     string
  reconciled_at:  string | null
}

interface WalletBalance {
  balance_credits:     number
  balance_payable_usd: number
}

async function fetchTransaction(txId: string): Promise<Transaction | null> {
  const res = await fetch(`${API}/api/payments/transactions/${txId}`, { credentials: 'include' })
  if (!res.ok) return null
  const body = await res.json() as { data?: Transaction }
  return body.data ?? null
}

async function fetchWallet(): Promise<WalletBalance | null> {
  const res = await fetch(`${API}/api/payments/wallet`, { credentials: 'include' })
  if (!res.ok) return null
  const body = await res.json() as { data?: WalletBalance }
  return body.data ?? null
}

// ── State components ──────────────────────────────────────────────────────────

function LoadingState() {
  return (
    <main className="max-w-lg mx-auto px-4 pt-24 pb-16 text-center">
      <Loader2 size={48} className="text-purple-400 mx-auto mb-4 animate-spin" />
      <p className="text-gray-400">Verifying payment…</p>
    </main>
  )
}

function SuccessState({ tx, wallet, credits }: { tx: Transaction; wallet: WalletBalance | null; credits: number }) {
  return (
    <main className="max-w-lg mx-auto px-4 pt-20 pb-16">
      {/* Hero */}
      <div className="text-center mb-8">
        <div className="relative inline-block mb-5">
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mx-auto"
            style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.3)' }}
          >
            <CheckCircle2 size={40} className="text-green-400" />
          </div>
          <div
            className="absolute -inset-1 rounded-full animate-ping opacity-20"
            style={{ background: 'rgba(34,197,94,0.3)' }}
            aria-hidden="true"
          />
        </div>
        <h1 className="text-2xl font-bold text-white mb-1">Payment Successful</h1>
        <p className="text-gray-400 text-sm">Your credits have been added to your wallet.</p>
      </div>

      {/* Summary card */}
      <div className="glass rounded-2xl p-6 space-y-4 mb-6">
        <div className="flex items-center justify-between">
          <span className="text-gray-400 text-sm">Credits added</span>
          <span className="text-2xl font-bold text-white flex items-center gap-1.5">
            <Coins size={18} className="text-yellow-400" />
            {credits.toLocaleString()}
          </span>
        </div>
        <div className="h-px" style={{ background: 'var(--color-glass-border, rgba(255,255,255,0.07))' }} />
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-400">Amount paid</span>
          <span className="text-white font-medium">
            ${tx.amount.toFixed(2)} {tx.currency.toUpperCase()}
          </span>
        </div>
        {wallet && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">New balance</span>
            <span className="text-purple-300 font-semibold">
              {wallet.balance_credits.toLocaleString()} credits
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-600">Reference</span>
          <span className="text-gray-500 font-mono">{tx.id.slice(0, 8).toUpperCase()}</span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-3">
        <Link
          href="/wallet"
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold text-white transition-all"
          style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
        >
          <Coins size={15} /> Go to Wallet
        </Link>
        <Link
          href="/"
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-medium transition-all"
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.07)',
            color: 'var(--color-text-secondary, #9ca3af)',
          }}
        >
          <Home size={14} /> Continue browsing
        </Link>
      </div>
    </main>
  )
}

function PendingState({ polls, onRefresh }: { polls: number; onRefresh: () => void }) {
  const elapsed = Math.floor((polls * POLL_INTERVAL_MS) / 1000)
  return (
    <main className="max-w-lg mx-auto px-4 pt-24 pb-16 text-center">
      <div
        className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-5"
        style={{ background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.25)' }}
      >
        <Clock size={36} className="text-yellow-400" />
      </div>
      <h1 className="text-2xl font-bold text-white mb-2">Payment Processing</h1>
      <p className="text-gray-400 text-sm mb-2">
        Your payment is being confirmed by the provider. This usually takes a few seconds.
      </p>
      {polls < MAX_POLLS ? (
        <p className="text-gray-600 text-xs mb-8">Checking automatically… ({elapsed}s)</p>
      ) : (
        <p className="text-yellow-400 text-xs mb-8">
          Taking longer than expected. Your credits will be added once the payment confirms.
        </p>
      )}
      <div className="flex flex-col gap-3 max-w-xs mx-auto">
        <button
          type="button"
          onClick={onRefresh}
          className="flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-medium w-full"
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: 'white',
          }}
        >
          <RefreshCw size={14} /> Check status now
        </button>
        <Link
          href="/wallet"
          className="flex items-center justify-center gap-2 py-2 text-sm"
          style={{ color: 'var(--color-text-muted, #6b7280)' }}
        >
          <ArrowLeft size={13} /> Back to Wallet
        </Link>
      </div>
    </main>
  )
}

function FailedState({ txId }: { txId: string }) {
  return (
    <main className="max-w-lg mx-auto px-4 pt-24 pb-16 text-center">
      <div
        className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-5"
        style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)' }}
      >
        <XCircle size={36} className="text-red-400" />
      </div>
      <h1 className="text-2xl font-bold text-white mb-2">Payment Failed</h1>
      <p className="text-gray-400 text-sm mb-2">
        Your payment could not be completed. You have not been charged.
      </p>
      <p className="text-gray-600 text-xs mb-8 font-mono">Ref: {txId.slice(0, 8).toUpperCase()}</p>
      <div className="flex flex-col gap-3 max-w-xs mx-auto">
        <Link
          href="/wallet/topup"
          className="flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
        >
          <RefreshCw size={14} /> Try Again
        </Link>
        <Link
          href="/wallet"
          className="flex items-center justify-center gap-2 py-2 text-sm"
          style={{ color: 'var(--color-text-muted, #6b7280)' }}
        >
          <ArrowLeft size={13} /> Back to Wallet
        </Link>
      </div>
    </main>
  )
}

function CancelledState() {
  return (
    <main className="max-w-lg mx-auto px-4 pt-24 pb-16 text-center">
      <div
        className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-5"
        style={{ background: 'rgba(107,114,128,0.12)', border: '1px solid rgba(107,114,128,0.25)' }}
      >
        <XCircle size={36} className="text-gray-400" />
      </div>
      <h1 className="text-2xl font-bold text-white mb-2">Payment Cancelled</h1>
      <p className="text-gray-400 text-sm mb-8">
        You cancelled the payment. No charges were made.
      </p>
      <div className="flex flex-col gap-3 max-w-xs mx-auto">
        <Link
          href="/wallet/topup"
          className="flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
        >
          <Coins size={14} /> Top Up Again
        </Link>
        <Link
          href="/wallet"
          className="flex items-center justify-center gap-2 py-2 text-sm"
          style={{ color: 'var(--color-text-muted, #6b7280)' }}
        >
          <ArrowLeft size={13} /> Back to Wallet
        </Link>
      </div>
    </main>
  )
}

// ── Main content (requires searchParams, must be inside Suspense) ──────────────

function TopupSuccessContent() {
  const params       = useSearchParams()
  const router       = useRouter()
  const transactionId = params.get('transactionId')

  const [tx,      setTx]      = useState<Transaction | null>(null)
  const [wallet,  setWallet]  = useState<WalletBalance | null>(null)
  const [loading, setLoading] = useState(true)
  const [polls,   setPolls]   = useState(0)

  const load = useCallback(async () => {
    if (!transactionId) { setLoading(false); return }

    const [txData, walletData] = await Promise.all([
      fetchTransaction(transactionId),
      fetchWallet(),
    ])

    setTx(txData)
    if (walletData) setWallet(walletData)
    setLoading(false)
  }, [transactionId])

  // Initial load
  useEffect(() => { load() }, [load])

  // Polling for pending/processing states
  useEffect(() => {
    if (!tx) return
    if (tx.status !== 'pending' && tx.status !== 'processing') return
    if (polls >= MAX_POLLS) return

    const timer = setTimeout(async () => {
      const updated = await fetchTransaction(transactionId!)
      if (updated) {
        setTx(updated)
        // Refresh wallet when status flips to completed
        if (updated.status === 'completed') {
          const w = await fetchWallet()
          if (w) setWallet(w)
        }
      }
      setPolls(p => p + 1)
    }, POLL_INTERVAL_MS)

    return () => clearTimeout(timer)
  }, [tx, polls, transactionId])

  if (!transactionId) return <CancelledState />
  if (loading)        return <LoadingState />
  if (!tx)            return <CancelledState />

  if (tx.status === 'completed') {
    const credits = Number(tx.metadata?.credits ?? Math.floor(tx.amount * 100))
    return <SuccessState tx={tx} wallet={wallet} credits={credits} />
  }

  if (tx.status === 'failed' || tx.status === 'refunded') {
    return <FailedState txId={tx.id} />
  }

  // pending | processing
  return (
    <PendingState
      polls={polls}
      onRefresh={async () => {
        setLoading(true)
        await load()
      }}
    />
  )
}

// ── Page export ───────────────────────────────────────────────────────────────

export default function TopupSuccessPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <TopupSuccessContent />
    </Suspense>
  )
}
