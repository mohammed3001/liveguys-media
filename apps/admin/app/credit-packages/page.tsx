import { createClient } from '@/lib/supabase/server'
import { CoinsIcon } from 'lucide-react'
import { PackageToggle, PackageEditButton, PackageCreateButton } from './packages-client'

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

export default async function CreditPackagesPage() {
  const supabase = await createClient()

  const { data } = await supabase
    .from('credit_packages')
    .select('id, name, credits, price_usd, currency, gateway_product_id, is_active, sort_order, created_at')
    .order('sort_order', { ascending: true })

  const rows         = (data ?? []) as CreditPackage[]
  const activeCount  = rows.filter(p => p.is_active).length
  const cheapest     = rows.filter(p => p.is_active).sort((a, b) => a.price_usd - b.price_usd)[0]
  const mostCredits  = rows.filter(p => p.is_active).sort((a, b) => b.credits - a.credits)[0]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Credit Packages</h1>
          <p className="text-gray-400 mt-1 text-sm">Credit bundles users can purchase to send gifts, unlock PPV and pay tips</p>
        </div>
        <PackageCreateButton />
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Packages', value: rows.length.toString(),              icon: <CoinsIcon className="w-5 h-5 text-indigo-400" /> },
          { label: 'Active',         value: activeCount.toString(),               icon: <CoinsIcon className="w-5 h-5 text-green-400" /> },
          { label: 'Cheapest',       value: cheapest ? `$${Number(cheapest.price_usd).toFixed(2)}` : '—', icon: <CoinsIcon className="w-5 h-5 text-yellow-400" /> },
          { label: 'Most Credits',   value: mostCredits ? mostCredits.credits.toLocaleString() : '—', icon: <CoinsIcon className="w-5 h-5 text-purple-400" /> },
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

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[800px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3 w-12">#</th>
              <th className="text-left px-5 py-3">Package</th>
              <th className="text-right px-5 py-3">Credits</th>
              <th className="text-right px-5 py-3">Price</th>
              <th className="text-right px-5 py-3">Credits / $</th>
              <th className="text-left px-5 py-3">Gateway ID</th>
              <th className="text-center px-5 py-3">Active</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(pkg => {
              const creditsPerDollar = pkg.price_usd > 0
                ? Math.round(pkg.credits / pkg.price_usd)
                : 0
              return (
                <tr key={pkg.id} className={` ${!pkg.is_active ? 'opacity-50' : ''}`}>
                  <td className="px-5 py-3 text-gray-600 text-xs font-mono">{pkg.sort_order}</td>

                  <td className="px-5 py-3">
                    <span className="text-white font-medium text-sm">{pkg.name}</span>
                  </td>

                  <td className="px-5 py-3 text-right text-yellow-400 font-mono font-semibold">
                    {pkg.credits.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-green-400 font-mono font-semibold">
                    ${Number(pkg.price_usd).toFixed(2)}
                    <span className="text-gray-600 font-normal ml-1 text-[10px]">{pkg.currency}</span>
                  </td>

                  <td className="px-5 py-3 text-right text-gray-400 text-xs font-mono">
                    {creditsPerDollar.toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-gray-500 text-xs font-mono">
                    {pkg.gateway_product_id
                      ? <span className="truncate max-w-[140px] inline-block">{pkg.gateway_product_id}</span>
                      : <span className="text-gray-700">—</span>}
                  </td>

                  <td className="px-5 py-3 flex justify-center">
                    <PackageToggle pkg={pkg} />
                  </td>

                  <td className="px-5 py-3 text-right">
                    <PackageEditButton pkg={pkg} />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-5 py-10 text-center text-gray-500">No credit packages configured.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-gray-600 text-xs">
        Credits/$ = value ratio shown to users. Gateway ID links this package to a Stripe price or CCBill product.
      </p>
    </div>
  )
}
