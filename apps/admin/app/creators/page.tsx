import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import {
  CheckCircleIcon, ClockIcon, XCircleIcon, ShieldAlertIcon,
  TrendingUpIcon, UsersIcon, VideoIcon, DollarSignIcon,
} from 'lucide-react'

interface CreatorRow {
  id: string
  kyc_status: string
  is_frozen: boolean
  is_active: boolean
  created_at: string
  profiles: {
    display_name: string
    username: string
    avatar_url: string | null
    follower_count: number
    is_verified: boolean
  } | null
  creator_eligibility: {
    can_monetize: boolean
    can_stream: boolean
    can_payout: boolean
    can_adult_content: boolean
  } | null
  wallets: {
    balance_payable_usd: number
    balance_credits: number
  } | null
}

const KYC_BADGE: Record<string, { label: string; cls: string }> = {
  approved:      { label: 'Approved',      cls: 'bg-green-900/50 text-green-400' },
  pending:       { label: 'Pending',        cls: 'bg-yellow-900/50 text-yellow-400' },
  processing:    { label: 'Processing',     cls: 'bg-blue-900/50 text-blue-400' },
  manual_review: { label: 'Manual Review',  cls: 'bg-orange-900/50 text-orange-400' },
  rejected:      { label: 'Rejected',       cls: 'bg-red-900/50 text-red-400' },
  none:          { label: 'None',           cls: 'bg-gray-800 text-gray-500' },
}

export default async function CreatorsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kyc?: string; eligible?: string; page?: string }>
}) {
  const params = await searchParams
  const page   = Math.max(1, Number(params.page ?? 1))
  const limit  = 30
  const offset = (page - 1) * limit
  const q      = params.q?.trim() ?? ''

  const supabase = await createClient()

  // ── Aggregate stats ───────────────────────────────────────────────────────
  const [
    { count: totalCreators },
    { count: kycApproved },
    { count: canMonetize },
    { count: pendingKyc },
  ] = await Promise.all([
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'creator'),
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'creator').eq('kyc_status', 'approved'),
    supabase.from('creator_eligibility').select('*', { count: 'exact', head: true }).eq('can_monetize', true),
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'creator').eq('kyc_status', 'manual_review'),
  ])

  // ── Creator list ──────────────────────────────────────────────────────────
  let query = supabase
    .from('users')
    .select(
      `id, kyc_status, is_frozen, is_active, created_at,
       profiles(display_name, username, avatar_url, follower_count, is_verified),
       creator_eligibility(can_monetize, can_stream, can_payout, can_adult_content),
       wallets(balance_payable_usd, balance_credits)`,
      { count: 'exact' }
    )
    .eq('role', 'creator')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.kyc)             query = query.eq('kyc_status', params.kyc)
  if (params.eligible === '1') query = query.eq('creator_eligibility.can_monetize', true)
  if (q)                       query = query.or(`email.ilike.%${q}%,profiles.username.ilike.%${q}%,profiles.display_name.ilike.%${q}%`)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as CreatorRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Creators</h1>
        <p className="text-gray-400 mt-1 text-sm">Manage creator accounts, KYC status and monetization eligibility</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Creators',   value: (totalCreators ?? 0).toLocaleString(), icon: <UsersIcon className="w-5 h-5 text-indigo-400" />,  cls: '' },
          { label: 'KYC Approved',     value: (kycApproved ?? 0).toLocaleString(),   icon: <CheckCircleIcon className="w-5 h-5 text-green-400" />, cls: '' },
          { label: 'Can Monetize',     value: (canMonetize ?? 0).toLocaleString(),   icon: <DollarSignIcon className="w-5 h-5 text-yellow-400" />, cls: '' },
          { label: 'Pending KYC Review', value: (pendingKyc ?? 0).toLocaleString(), icon: <ShieldAlertIcon className="w-5 h-5 text-orange-400" />, cls: (pendingKyc ?? 0) > 0 ? 'border-orange-800/50' : '' },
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
        <input
          name="q" type="search" defaultValue={q}
          placeholder="Search by username or name…"
          className="input-glass w-60"
        />
        <select name="kyc" defaultValue={params.kyc ?? ''}
          className="input-glass">
          <option value="">All KYC statuses</option>
          {['none','pending','processing','manual_review','approved','rejected'].map(s => (
            <option key={s} value={s}>{s.replace('_',' ')}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 input-glass text-gray-300 text-sm rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" name="eligible" value="1" defaultChecked={params.eligible === '1'} className="accent-indigo-500" />
          Monetization enabled
        </label>
        <button type="submit" className="btn-primary text-sm px-4 py-2">Filter</button>
        <a href="/creators" className="btn-ghost text-sm px-4 py-2">Reset</a>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full text-sm min-w-[1100px]">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Creator</th>
              <th className="text-left px-5 py-3">KYC</th>
              <th className="text-left px-5 py-3">Eligibility</th>
              <th className="text-right px-5 py-3">Followers</th>
              <th className="text-right px-5 py-3">Payable (USD)</th>
              <th className="text-right px-5 py-3">Credits</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Joined</th>
              <th className="px-5 py-3 w-20"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(creator => {
              const kyc = KYC_BADGE[creator.kyc_status] ?? KYC_BADGE.none
              const e   = creator.creator_eligibility
              return (
                <tr key={creator.id} className="group">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                        {creator.profiles?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-white font-medium text-sm">{creator.profiles?.display_name ?? '—'}</span>
                          {creator.profiles?.is_verified && (
                            <CheckCircleIcon className="w-3.5 h-3.5 text-blue-400" />
                          )}
                        </div>
                        <div className="text-gray-500 text-xs">@{creator.profiles?.username ?? '—'}</div>
                      </div>
                    </div>
                  </td>

                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${kyc.cls}`}>{kyc.label}</span>
                  </td>

                  <td className="px-5 py-3">
                    {e ? (
                      <div className="flex gap-1">
                        {([['M','can_monetize'],['S','can_stream'],['P','can_payout'],['A','can_adult_content']] as const).map(([k,f]) => (
                          <span key={k} title={f.replace('can_','')}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${e[f] ? 'bg-green-900/60 text-green-400' : 'bg-gray-800 text-gray-600'}`}>
                            {k}
                          </span>
                        ))}
                      </div>
                    ) : <span className="text-gray-700 text-xs">—</span>}
                  </td>

                  <td className="px-5 py-3 text-right text-gray-300 text-xs font-mono">
                    {(creator.profiles?.follower_count ?? 0).toLocaleString()}
                  </td>

                  <td className="px-5 py-3 text-right text-green-400 text-xs font-mono">
                    ${Number(creator.wallets?.balance_payable_usd ?? 0).toFixed(2)}
                  </td>

                  <td className="px-5 py-3 text-right text-gray-300 text-xs font-mono">
                    {(creator.wallets?.balance_credits ?? 0).toLocaleString()}
                  </td>

                  <td className="px-5 py-3">
                    {creator.is_frozen
                      ? <span className="text-xs text-red-400">Frozen</span>
                      : creator.is_active
                        ? <span className="text-xs text-green-400">Active</span>
                        : <span className="text-xs text-gray-500">Inactive</span>}
                  </td>

                  <td className="px-5 py-3 text-gray-600 text-xs whitespace-nowrap">
                    {new Date(creator.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <Link href={`/users/${creator.id}`}
                      className="text-gray-600 hover:text-indigo-400 text-xs transition-colors opacity-0 group-hover:opacity-100">
                      Manage →
                    </Link>
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-5 py-10 text-center text-gray-500">No creators found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Page {page} of {totalPages} ({count?.toLocaleString()} creators)</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Previous
              </a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-ghost px-3 py-1.5 text-sm">
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
