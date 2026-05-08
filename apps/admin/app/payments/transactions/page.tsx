import { createClient } from '@/lib/supabase/server'

interface Transaction {
  id: string
  user_id: string
  gateway_code: string
  gateway_ref: string | null
  operation_type: string
  amount: number
  currency: string
  status: string
  platform_fee: number | null
  net_amount: number | null
  error_message: string | null
  created_at: string
}

const STATUS_STYLES: Record<string, string> = {
  completed:   'bg-green-900/50 text-green-400',
  pending:     'bg-yellow-900/50 text-yellow-400',
  processing:  'bg-blue-900/50 text-blue-400',
  failed:      'bg-red-900/50 text-red-400',
  refunded:    'bg-purple-900/50 text-purple-400',
  disputed:    'bg-orange-900/50 text-orange-400',
}

const OP_LABELS: Record<string, string> = {
  topup:        'Top-up',
  subscription: 'Subscription',
  ppv:          'PPV',
  tip:          'Tip',
  gift:         'Gift',
  payout:       'Payout',
  refund:       'Refund',
}

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(amount)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; gateway?: string; page?: string }>
}) {
  const params = await searchParams
  const page = Math.max(1, Number(params.page ?? 1))
  const pageSize = 25
  const offset = (page - 1) * pageSize

  const supabase = await createClient()
  let query = supabase
    .from('payment_transactions')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + pageSize - 1)

  if (params.status) query = query.eq('status', params.status)
  if (params.gateway) query = query.eq('gateway_code', params.gateway)

  const { data, count } = await query
  const rows = (data ?? []) as Transaction[]
  const totalPages = Math.ceil((count ?? 0) / pageSize)

  const { data: gateways } = await supabase
    .from('payment_gateways')
    .select('code, name')
    .order('priority')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Transactions</h1>
        <p className="text-gray-400 mt-1 text-sm">
          {count?.toLocaleString() ?? 0} total transactions
        </p>
      </div>

      {/* Filters */}
      <form className="flex flex-wrap gap-3">
        <select
          name="status"
          defaultValue={params.status ?? ''}
          className="input-glass"
        >
          <option value="">All statuses</option>
          {['pending','processing','completed','failed','refunded','disputed'].map((s) => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <select
          name="gateway"
          defaultValue={params.gateway ?? ''}
          className="input-glass"
        >
          <option value="">All gateways</option>
          {(gateways ?? []).map((g) => (
            <option key={g.code} value={g.code}>{g.name}</option>
          ))}
        </select>
        <button
          type="submit"
          className="btn-primary text-sm px-4 py-2"
        >
          Filter
        </button>
        <a
          href="/payments/transactions"
          className="btn-ghost text-sm px-4 py-2"
        >
          Reset
        </a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Date</th>
              <th className="text-left px-5 py-3">User</th>
              <th className="text-left px-5 py-3">Type</th>
              <th className="text-left px-5 py-3">Gateway</th>
              <th className="text-right px-5 py-3">Amount</th>
              <th className="text-right px-5 py-3">Fee</th>
              <th className="text-right px-5 py-3">Net</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Ref</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((tx) => (
              <tr key={tx.id} className="hover:bg-gray-800/50 transition-colors">
                <td className="px-5 py-3 text-gray-400 whitespace-nowrap">{formatDate(tx.created_at)}</td>
                <td className="px-5 py-3 text-gray-300 font-mono text-xs">{tx.user_id.slice(0, 8)}…</td>
                <td className="px-5 py-3 text-gray-300">{OP_LABELS[tx.operation_type] ?? tx.operation_type}</td>
                <td className="px-5 py-3">
                  <span className="bg-gray-800 text-gray-300 font-mono text-xs px-2 py-0.5 rounded">
                    {tx.gateway_code}
                  </span>
                </td>
                <td className="px-5 py-3 text-white text-right font-medium">
                  {formatAmount(tx.amount, tx.currency)}
                </td>
                <td className="px-5 py-3 text-gray-400 text-right">
                  {tx.platform_fee != null ? formatAmount(tx.platform_fee, tx.currency) : '—'}
                </td>
                <td className="px-5 py-3 text-green-400 text-right">
                  {tx.net_amount != null ? formatAmount(tx.net_amount, tx.currency) : '—'}
                </td>
                <td className="px-5 py-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLES[tx.status] ?? 'bg-gray-800 text-gray-400'}`}>
                    {tx.status}
                  </span>
                  {tx.error_message && (
                    <p className="text-red-400 text-xs mt-0.5 truncate max-w-[180px]" title={tx.error_message}>
                      {tx.error_message}
                    </p>
                  )}
                </td>
                <td className="px-5 py-3 text-gray-500 font-mono text-xs">
                  {tx.gateway_ref ?? '—'}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-5 py-10 text-center text-gray-500">
                  No transactions found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>
            Page {page} of {totalPages} ({count?.toLocaleString()} results)
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <a
                href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm"
              >
                Previous
              </a>
            )}
            {page < totalPages && (
              <a
                href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm"
              >
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
