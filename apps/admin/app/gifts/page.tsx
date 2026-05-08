import { createClient } from '@/lib/supabase/server'
import { GiftIcon } from 'lucide-react'
import { GiftToggle, GiftEditButton, GiftCreateButton } from './gifts-client'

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

export default async function GiftsPage() {
  const supabase = await createClient()

  const [
    { data: gifts },
    { count: totalSent },
  ] = await Promise.all([
    supabase
      .from('gift_catalog')
      .select('id, name, slug, icon_url, credits_cost, creator_credit_pct, is_active, sort_order, created_at')
      .order('sort_order', { ascending: true }),
    supabase.from('gift_transactions').select('*', { count: 'exact', head: true }),
  ])

  const rows       = (gifts ?? []) as Gift[]
  const activeCount   = rows.filter(g => g.is_active).length
  const inactiveCount = rows.filter(g => !g.is_active).length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Gift Catalog</h1>
          <p className="text-gray-400 mt-1 text-sm">Manage virtual gifts — credits cost, creator cut, sort order</p>
        </div>
        <GiftCreateButton />
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Gifts',    value: rows.length.toString(),              icon: <GiftIcon className="w-5 h-5 text-indigo-400" /> },
          { label: 'Active',         value: activeCount.toString(),               icon: <GiftIcon className="w-5 h-5 text-green-400" /> },
          { label: 'Inactive',       value: inactiveCount.toString(),             icon: <GiftIcon className="w-5 h-5 text-gray-500" /> },
          { label: 'Total Sent',     value: (totalSent ?? 0).toLocaleString(),    icon: <GiftIcon className="w-5 h-5 text-yellow-400" /> },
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
              <th className="text-left px-5 py-3">Gift</th>
              <th className="text-left px-5 py-3">Slug</th>
              <th className="text-right px-5 py-3">Credits cost</th>
              <th className="text-right px-5 py-3">Creator cut</th>
              <th className="text-right px-5 py-3">Platform cut</th>
              <th className="text-center px-5 py-3">Active</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(gift => (
              <tr key={gift.id} className={` ${!gift.is_active ? 'opacity-50' : ''}`}>
                <td className="px-5 py-3 text-gray-600 text-xs font-mono">{gift.sort_order}</td>

                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    {gift.icon_url
                      ? <img src={gift.icon_url} alt={gift.name} className="w-6 h-6 rounded object-cover" />
                      : <div className="w-6 h-6 rounded bg-gray-700 flex items-center justify-center text-gray-500 text-[10px]">?</div>}
                    <span className="text-white font-medium text-sm">{gift.name}</span>
                  </div>
                </td>

                <td className="px-5 py-3 text-gray-400 text-xs font-mono">{gift.slug}</td>

                <td className="px-5 py-3 text-right text-yellow-400 font-mono text-sm font-semibold">
                  {gift.credits_cost.toLocaleString()}
                </td>

                <td className="px-5 py-3 text-right text-green-400 text-xs font-mono">
                  {gift.creator_credit_pct.toFixed(1)}%
                </td>

                <td className="px-5 py-3 text-right text-indigo-400 text-xs font-mono">
                  {(100 - gift.creator_credit_pct).toFixed(1)}%
                </td>

                <td className="px-5 py-3 flex justify-center">
                  <GiftToggle gift={gift} />
                </td>

                <td className="px-5 py-3 text-right">
                  <GiftEditButton gift={gift} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-5 py-10 text-center text-gray-500">No gifts configured.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-gray-600 text-xs">
        Sort order: lower number = shown first in-app. Platform cut = 100% − Creator cut.
      </p>
    </div>
  )
}
