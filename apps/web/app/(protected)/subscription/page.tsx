'use client'

/**
 * Subscription / paywall page.
 *
 * - Fetches the default RC offering on mount.
 * - Shows each package with price and period.
 * - Initiates an RC Web Billing purchase (Stripe-backed) via purchases-js.
 * - Re-uses the user's Supabase UUID as the RC App User ID so entitlements
 *   are shared with the mobile app immediately after purchase.
 */

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { Loader2, CheckCircle2, Crown, Zap, RefreshCw } from 'lucide-react'
import type { Offerings, Package, CustomerInfo } from '@revenuecat/purchases-js'

import { createClient } from '../../../lib/supabase/client'
import {
  configureRevenueCat,
  getOfferings,
  hasPremiumAccess,
  purchasePackage,
  ENTITLEMENT_PREMIUM,
  type PurchaseOutcome,
} from '../../../lib/revenuecat'

// ── Types ─────────────────────────────────────────────────────────────────────

type PageState = 'loading' | 'already_subscribed' | 'show_plans' | 'purchasing' | 'success' | 'error'

// ── Component ─────────────────────────────────────────────────────────────────

export default function SubscriptionPage() {
  const [pageState,    setPageState]    = useState<PageState>('loading')
  const [offerings,    setOfferings]    = useState<Offerings | null>(null)
  const [selectedPkg,  setSelectedPkg]  = useState<Package | null>(null)
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null)
  const [errorMsg,     setErrorMsg]     = useState<string | null>(null)
  const [userEmail,    setUserEmail]    = useState('')

  // ── Init: configure RC with the Supabase user ID ───────────────────────────

  const init = useCallback(async () => {
    setPageState('loading')
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setPageState('error')
        setErrorMsg('You must be logged in to manage subscriptions.')
        return
      }

      setUserEmail(user.email ?? '')
      await configureRevenueCat(user.id)

      const [isPremium, offers] = await Promise.all([
        hasPremiumAccess(),
        getOfferings(),
      ])

      if (isPremium) {
        setPageState('already_subscribed')
        return
      }

      setOfferings(offers)

      // Pre-select the first package in the default offering
      const defaultPkg = offers?.current?.availablePackages?.[0] ?? null
      setSelectedPkg(defaultPkg)

      setPageState('show_plans')
    } catch (err) {
      setPageState('error')
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load plans')
    }
  }, [])

  useEffect(() => { init() }, [init])

  // ── Purchase ───────────────────────────────────────────────────────────────

  async function handlePurchase() {
    if (!selectedPkg) return
    setPageState('purchasing')
    setErrorMsg(null)

    const outcome: PurchaseOutcome = await purchasePackage(selectedPkg, userEmail)

    if (outcome.cancelled) {
      setPageState('show_plans')
      return
    }
    if (!outcome.success || !outcome.customerInfo) {
      setPageState('error')
      setErrorMsg(outcome.error ?? 'Purchase failed. Please try again.')
      return
    }

    setCustomerInfo(outcome.customerInfo)
    setPageState('success')
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  if (pageState === 'loading' || pageState === 'purchasing') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black">
        <div className="flex flex-col items-center gap-4 text-white">
          <Loader2 className="h-10 w-10 animate-spin text-purple-400" aria-hidden="true" />
          <p className="text-sm text-zinc-400">
            {pageState === 'purchasing' ? 'Processing your payment…' : 'Loading plans…'}
          </p>
        </div>
      </div>
    )
  }

  if (pageState === 'already_subscribed') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="max-w-sm text-center text-white">
          <CheckCircle2 className="mx-auto mb-4 h-16 w-16 text-green-400" aria-hidden="true" />
          <h1 className="mb-2 text-2xl font-bold">You&apos;re subscribed!</h1>
          <p className="text-zinc-400">
            You already have an active premium subscription. Enjoy full access.
          </p>
        </div>
      </div>
    )
  }

  if (pageState === 'success') {
    const active = customerInfo?.entitlements.active[ENTITLEMENT_PREMIUM]
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="max-w-sm text-center text-white">
          <CheckCircle2 className="mx-auto mb-4 h-16 w-16 text-green-400" aria-hidden="true" />
          <h1 className="mb-2 text-2xl font-bold">Welcome to Premium!</h1>
          <p className="text-zinc-400">
            Your subscription is active.
            {active?.expirationDate &&
              ` Renews on ${new Date(active.expirationDate).toLocaleDateString()}.`}
          </p>
          <Link href="/" className="mt-6 inline-block rounded-lg bg-purple-600 px-6 py-3 font-semibold hover:bg-purple-700">
            Start watching
          </Link>
        </div>
      </div>
    )
  }

  if (pageState === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="max-w-sm text-center text-white">
          <p className="mb-4 text-red-400">{errorMsg ?? 'Something went wrong.'}</p>
          <button
            onClick={init}
            className="flex items-center gap-2 rounded-lg border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    )
  }

  // ── Show plans ─────────────────────────────────────────────────────────────

  const packages = offerings?.current?.availablePackages ?? []

  return (
    <main className="min-h-screen bg-black px-4 py-16 text-white">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-10 text-center">
          <Crown className="mx-auto mb-3 h-10 w-10 text-yellow-400" aria-hidden="true" />
          <h1 className="text-3xl font-bold">Go Premium</h1>
          <p className="mt-2 text-zinc-400">
            Unlock all private streams, exclusive content, and creator tools.
          </p>
        </div>

        {/* Package list */}
        {packages.length === 0 ? (
          <p className="text-center text-zinc-500">No plans available right now.</p>
        ) : (
          <ul className="space-y-4" role="list" aria-label="Subscription plans">
            {packages.map((pkg) => {
              const price   = pkg.rcBillingProduct?.currentPrice
              const isSelected = selectedPkg?.identifier === pkg.identifier

              return (
                <li key={pkg.identifier}>
                  <button
                    type="button"
                    onClick={() => setSelectedPkg(pkg)}
                    aria-pressed={isSelected}
                    className={[
                      'w-full rounded-xl border p-5 text-left transition-all',
                      isSelected
                        ? 'border-purple-500 bg-purple-900/30 ring-2 ring-purple-500'
                        : 'border-zinc-700 bg-zinc-900 hover:border-zinc-500',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{pkg.rcBillingProduct?.displayName ?? pkg.identifier}</p>
                        <p className="mt-0.5 text-sm text-zinc-400">
                          {pkg.rcBillingProduct?.description ?? ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold">
                          {price ? `${price.formattedPrice}` : '—'}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {(pkg.packageType as string) === 'MONTHLY'  && 'per month'}
                          {(pkg.packageType as string) === 'ANNUAL'   && 'per year'}
                          {(pkg.packageType as string) === 'WEEKLY'   && 'per week'}
                          {(pkg.packageType as string) === 'LIFETIME' && 'one-time'}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {/* CTA */}
        {selectedPkg && (
          <button
            type="button"
            onClick={handlePurchase}
            disabled={!selectedPkg}
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 py-4 font-semibold text-white transition hover:bg-purple-700 disabled:opacity-50"
          >
            <Zap className="h-5 w-5" aria-hidden="true" />
            Subscribe now
          </button>
        )}

        {/* Restore notice */}
        <p className="mt-6 text-center text-xs text-zinc-600">
          Purchases made on iOS or Android are automatically synced.
          Subscriptions renew automatically. Cancel anytime.
        </p>
      </div>
    </main>
  )
}
