import { createClient } from '@/lib/supabase/server'
import { DollarSignIcon, ClockIcon, CheckCircleIcon, XCircleIcon, RefreshCwIcon } from 'lucide-react'
import { PayoutActionForm } from './payout-action-form'

interface PayoutRow {
  id: string
  amount: number
  currency: string
  net_amount: number | null
  platform_fee: number | null
  status: 'pending' | 'processing' | 'completed' | 'failed'
  gateway_code: string
  retry_count: number | null
  notes: string | null
  processed_at: string | null
  created_at: string
  creator_id: string
  users: { profiles: { display_name: string; username: string } | null } | null
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending:    { label: 'Pending',    cls: 'bg-yellow-900/50 text-yellow-400' },
  processing: { label: 'Processing', cls: 'bg-blue-900/50 text-blue-400' },
  completed:  { label: 'Completed',  cls: 'bg-green-900/50 text-green-400' },
  failed:     { label: 'Failed',     cls: 'bg-red-900/50 text-red-400' },
}

export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 30
  const offset = (page - 1) * limit

  const supabase = await createClient()

  const [
    { count: totalPayouts },
    { count: pendingPayouts },
    { count: completedPayouts },
    { count: failedPayouts },
    pendingAmountResult,
  ] = await Promise.all([
    supabase.from('payouts').select('*', { count: 'exact', head: true }),
    supabase.from('payouts').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('payouts').select('*', { count: 'exact', head: true }).eq('status', 'completed'),
    supabase.from('payouts').select('*', { count: 'exact', head: true }).eq('status', 'failed'),
    supabase.from('payouts').select('amount').eq('status', 'pending'),
  ])

  const pendingTotal = (pendingAmountResult.data ?? [])
    .reduce((sum, r) => sum + Number(r.amount), 0)

  let query = supabase
    .from('payouts')
    .select(
      `id, amount, currency, net_amount, platform_fee, status, gateway_code,
       retry_count, notes, processed_at, created_at, creator_id,
       users!creator_id(profiles(display_name, username))`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.status) query = query.eq('status', params.status)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as PayoutRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Payouts</h1>
        <p className="text-gray-400 mt-1 text-sm">Manage creator payout requests — approve, reject, or retry</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Payouts',    value: (totalPayouts     ?? 0).toLocaleString(), icon: <DollarSignIcon className="w-5 h-5 text-indigo-400" />,  cls: '' },
          { label: 'Pending',          value: `$${pendingTotal.toFixed(2)}`,             icon: <ClockIcon className="w-5 h-5 text-yellow-400" />,       cls: (pendingPayouts ?? 0) > 0 ? 'border-yellow-800/50' : '' },
          { label: 'Completed',        value: (completedPayouts ?? 0).toLocaleString(),  icon: <CheckCircleIcon className="w-5 h-5 text-green-400" />,   cls: '' },
          { label: 'Failed',           value: (failedPayouts    ?? 0).toLocaleString(),  icon: <XCircleIcon className="w-5 h-5 text-red-400" />,         cls: (failedPayouts ?? 0) > 0 ? 'border-red-900/40' : '' },
        ].map(s => (
          <div key={s.label} className={`glass-card ${s.cls} p-4 flex items-center gap-4`}>
            <div className="p-2 bg-gray-800 rounded-lg">{s.icon}</div>
            <div>
              <p className="text-xs text-gray-400">{s.label}</p>
              <p className="text-xl font-bold text-white">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <form className="flex flex-wrap gap-3">
        <select name="status" defaultValue={params.status ?? ''}
          className="input-glass">
          <option value="">All statuses</option>
          {['pending', 'processing', 'completed', 'failed'].map(s => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/payouts" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[1000px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Creator</th>
              <th className="text-right px-5 py-3">Amount</th>
              <th className="text-right px-5 py-3">Net</th>
              <th className="text-right px-5 py-3">Fee</th>
              <th className="text-left px-5 py-3">Gateway</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Requested</th>
              <th className="text-left px-5 py-3">Processed</th>
              <th className="px-5 py-3 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(payout => {
              const badge = STATUS_BADGE[payout.status] ?? STATUS_BADGE.pending
              return (
                <tr key={payout.id}>
                  <td className="px-5 py-3">
                    <div className="text-white text-xs font-medium">{payout.users?.profiles?.display_name ?? '—'}</div>
                    <div className="text-gray-500 text-[10px]">@{payout.users?.profiles?.username ?? '—'}</div>
                  </td>

                  <td className="px-5 py-3 text-right text-white font-mono font-semibold">
                    ${Number(payout.amount).toFixed(2)}
                    <span className="text-gray-600 text-[10px] ml-1">{payout.currency}</span>
                  </td>

                  <td className="px-5 py-3 text-right text-green-400 font-mono text-xs">
                    {payout.net_amount != null ? `$${Number(payout.net_amount).toFixed(2)}` : '—'}
                  </td>

                  <td className="px-5 py-3 text-right text-red-400 font-mono text-xs">
                    {payout.platform_fee != null ? `$${Number(payout.platform_fee).toFixed(2)}` : '—'}
                  </td>

                  <td className="px-5 py-3 text-gray-400 text-xs font-mono">{payout.gateway_code}</td>

                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>{badge.label}</span>
                      {(payout.retry_count ?? 0) > 0 && (
                        <span className="text-gray-600 text-[10px] flex items-center gap-0.5">
                          <RefreshCwIcon className="w-2.5 h-2.5" />{payout.retry_count}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(payout.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {payout.processed_at ? new Date(payout.processed_at).toLocaleDateString() : '—'}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <PayoutActionForm payoutId={payout.id} status={payout.status} />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-5 py-10 text-center text-gray-500">No payouts found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} payouts)</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">Previous</a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">Next</a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
