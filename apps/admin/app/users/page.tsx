import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { ShieldAlertIcon, CheckCircleIcon, ClockIcon, XCircleIcon, LockIcon } from 'lucide-react'

interface UserRow {
  id: string
  email: string | null
  phone: string | null
  role: string
  country_code: string | null
  kyc_status: string
  is_active: boolean
  is_frozen: boolean
  frozen_reason: string | null
  created_at: string
  profiles: { display_name: string; username: string; avatar_url: string | null } | null
  creator_eligibility: {
    can_monetize: boolean
    can_stream: boolean
    can_adult_content: boolean
    can_payout: boolean
  } | null
  wallets: { balance_credits: number; balance_payable_usd: number } | null
}

const KYC_ICON = {
  approved:      <CheckCircleIcon className="w-4 h-4 text-green-400" />,
  pending:       <ClockIcon className="w-4 h-4 text-yellow-400" />,
  processing:    <ClockIcon className="w-4 h-4 text-blue-400" />,
  manual_review: <ShieldAlertIcon className="w-4 h-4 text-orange-400" />,
  rejected:      <XCircleIcon className="w-4 h-4 text-red-400" />,
  expired:       <XCircleIcon className="w-4 h-4 text-gray-500" />,
  none:          <span className="text-gray-600 text-xs">—</span>,
}

const KYC_COLOR: Record<string, string> = {
  approved:      'text-green-400',
  pending:       'text-yellow-400',
  processing:    'text-blue-400',
  manual_review: 'text-orange-400',
  rejected:      'text-red-400',
  expired:       'text-gray-500',
  none:          'text-gray-600',
}

function EligibilityDots({ e }: { e: UserRow['creator_eligibility'] }) {
  if (!e) return <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>—</span>
  const flags = [
    { key: 'M', label: 'Monetize',  on: e.can_monetize },
    { key: 'S', label: 'Stream',    on: e.can_stream },
    { key: 'P', label: 'Payout',    on: e.can_payout },
    { key: 'A', label: 'Adult',     on: e.can_adult_content },
  ]
  return (
    <div className="flex gap-1">
      {flags.map(f => (
        <span
          key={f.key}
          title={f.label}
          className="text-[10px] font-bold px-1.5 py-0.5 rounded"
          style={f.on
            ? { background: 'rgba(34,197,94,0.15)', color: '#4ade80' }
            : { background: 'var(--color-glass-200)', color: 'var(--color-text-muted)' }}
        >
          {f.key}
        </span>
      ))}
    </div>
  )
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; kyc?: string; frozen?: string; page?: string; q?: string }>
}) {
  const params  = await searchParams
  const page    = Math.max(1, Number(params.page ?? 1))
  const limit   = 30
  const offset  = (page - 1) * limit
  const q       = params.q?.trim() ?? ''

  const supabase = await createClient()

  let query = supabase
    .from('users')
    .select(
      `id, email, phone, role, country_code, kyc_status, is_active, is_frozen, frozen_reason, created_at,
       profiles(display_name, username, avatar_url),
       creator_eligibility(can_monetize, can_stream, can_adult_content, can_payout),
       wallets(balance_credits, balance_payable_usd)`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (params.role)        query = query.eq('role', params.role)
  if (params.kyc)         query = query.eq('kyc_status', params.kyc)
  if (params.frozen === '1') query = query.eq('is_frozen', true)
  if (q)                  query = query.or(`email.ilike.%${q}%,profiles.username.ilike.%${q}%,profiles.display_name.ilike.%${q}%`)

  const { data, count } = await query
  const rows       = (data ?? []) as unknown as UserRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
          {count?.toLocaleString()} {q ? `results for "${q}"` : 'total users'}
        </p>
      </div>

      {/* Filters */}
      <form className="flex flex-wrap gap-2">
        <input
          name="q" type="search" defaultValue={q}
          placeholder="Search email, username, name…"
          className="input-glass w-56"
          style={{ paddingTop: '0.4rem', paddingBottom: '0.4rem' }}
        />
        <select name="role" defaultValue={params.role ?? ''} className="input-glass w-auto">
          <option value="">All roles</option>
          {['viewer', 'creator', 'admin'].map(r => (
            <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
          ))}
        </select>
        <select name="kyc" defaultValue={params.kyc ?? ''} className="input-glass w-auto">
          <option value="">All KYC</option>
          {['none', 'pending', 'processing', 'manual_review', 'approved', 'rejected', 'expired'].map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 input-glass w-auto px-3 cursor-pointer text-sm"
          style={{ color: 'var(--color-text-secondary)' }}>
          <input type="checkbox" name="frozen" value="1" defaultChecked={params.frozen === '1'}
            style={{ accentColor: 'var(--color-brand-purple)' }} />
          Frozen
        </label>
        <button type="submit" className="btn-primary px-4 py-1.5 text-sm">Filter</button>
        <Link href="/users" className="btn-ghost px-4 py-1.5 text-sm">Reset</Link>
      </form>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        <table className="data-table min-w-[1000px]">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>KYC</th>
              <th>Eligibility</th>
              <th className="text-right">Credits</th>
              <th className="text-right">Payable USD</th>
              <th>Status</th>
              <th>Joined</th>
              <th className="w-20"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(user => (
              <tr key={user.id} className="group">
                <td>
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
                    >
                      {user.profiles?.display_name?.[0]?.toUpperCase() ?? '?'}
                    </div>
                    <div>
                      <div className="font-medium text-sm" style={{ color: 'var(--color-text-primary)' }}>
                        {user.profiles?.display_name ?? 'No profile'}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        {user.profiles?.username ? `@${user.profiles.username}` : user.email ?? user.phone ?? user.id.slice(0, 8)}
                      </div>
                    </div>
                  </div>
                </td>

                <td>
                  <span className={`badge ${
                    user.role === 'admin'   ? 'badge-purple' :
                    user.role === 'creator' ? 'badge-blue'   : 'badge-gray'
                  }`}>
                    {user.role}
                  </span>
                </td>

                <td>
                  <div className={`flex items-center gap-1.5 ${KYC_COLOR[user.kyc_status] ?? ''}`}>
                    {KYC_ICON[user.kyc_status as keyof typeof KYC_ICON] ?? KYC_ICON.none}
                    <span className="text-xs capitalize">{user.kyc_status.replace('_', ' ')}</span>
                  </div>
                </td>

                <td><EligibilityDots e={user.creator_eligibility} /></td>

                <td className="text-right font-mono text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {user.wallets?.balance_credits?.toLocaleString() ?? '—'}
                </td>

                <td className="text-right font-mono text-xs" style={{ color: '#22c55e' }}>
                  {user.wallets?.balance_payable_usd != null
                    ? `$${Number(user.wallets.balance_payable_usd).toFixed(2)}` : '—'}
                </td>

                <td>
                  {user.is_frozen ? (
                    <span className="badge badge-red flex items-center gap-1 w-fit" title={user.frozen_reason ?? ''}>
                      <LockIcon className="w-3 h-3" /> Frozen
                    </span>
                  ) : user.is_active ? (
                    <span className="badge badge-green">Active</span>
                  ) : (
                    <span className="badge badge-gray">Inactive</span>
                  )}
                </td>

                <td className="text-xs whitespace-nowrap" style={{ color: 'var(--color-text-muted)' }}>
                  {new Date(user.created_at).toLocaleDateString()}
                </td>

                <td className="text-right">
                  <a href={`/users/${user.id}`}
                    className="text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ color: 'var(--color-brand-purple)' }}>
                    Manage →
                  </a>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-10 text-center" style={{ color: 'var(--color-text-muted)' }}>
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm" style={{ color: 'var(--color-text-muted)' }}>
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            {page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`} className="btn-ghost px-3 py-1.5 text-sm">
                Previous
              </a>
            )}
            {page < totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`} className="btn-ghost px-3 py-1.5 text-sm">
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
