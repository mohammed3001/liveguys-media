import { createClient } from '@/lib/supabase/server'
import {
  UsersIcon, VideoIcon, ShieldAlertIcon, ClockIcon,
  DollarSignIcon, FileTextIcon, UserPlusIcon, BadgeCheckIcon,
  TrendingUp,
} from 'lucide-react'
import Link from 'next/link'

interface SparkDay   { day: string; total: number }
interface RevenueType { wallet_type: string; total: number }
interface TopCreator  { user_id: string; balance_payable_usd: number; profiles: { display_name: string; username: string } | null }

interface DashboardData {
  totalUsers: number; creators: number; activeLive: number; pendingKyc: number
  revenueToday: number; pendingPayouts: number; totalPosts: number; newUsersToday: number
  sparkline: SparkDay[]; revenueByType: RevenueType[]; topCreators: TopCreator[]
}

async function fetchDashboardData(): Promise<DashboardData> {
  const supabase = await createClient()

  const [
    totalUsersRes, creatorsRes, activeLiveRes, pendingKycRes,
    revenueTodayRes, pendingPayoutsRes, totalPostsRes, newUsersTodayRes,
    sparklineRes, revenueByTypeRes, topCreatorsRes,
  ] = await Promise.allSettled([
    supabase.from('users').select('*', { count: 'exact', head: true }),
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'creator'),
    supabase.from('live_sessions').select('*', { count: 'exact', head: true }).eq('status', 'live'),
    supabase.from('kyc_submissions').select('*', { count: 'exact', head: true }).eq('status', 'manual_review'),
    supabase.from('wallet_ledger').select('amount').eq('entry_type', 'credit').gte('created_at', new Date().toISOString().slice(0, 10)),
    supabase.from('payouts').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('posts').select('*', { count: 'exact', head: true }).is('deleted_at', null),
    supabase.from('users').select('*', { count: 'exact', head: true }).gte('created_at', new Date().toISOString().slice(0, 10)),
    supabase.from('wallet_ledger').select('created_at, amount').eq('entry_type', 'credit').gte('created_at', (() => { const d = new Date(); d.setDate(d.getDate() - 6); return d.toISOString().slice(0, 10) })()),
    supabase.from('wallet_ledger').select('wallet_type, amount').eq('entry_type', 'credit').gte('created_at', new Date().toISOString().slice(0, 10)),
    supabase.from('wallets').select('user_id, balance_payable_usd, profiles(display_name, username)').order('balance_payable_usd', { ascending: false }).limit(5),
  ])

  const safeCount = (res: PromiseSettledResult<{ count: number | null }>) =>
    res.status === 'fulfilled' ? (res.value.count ?? 0) : 0

  const safeData = <T,>(res: PromiseSettledResult<{ data: T[] | null }>): T[] =>
    res.status === 'fulfilled' ? (res.value.data ?? []) : []

  const revEntries = safeData(revenueTodayRes as PromiseSettledResult<{ data: { amount: number }[] | null }>)
  const revenueToday = revEntries.reduce((acc, e) => acc + (Number(e.amount) || 0), 0)

  const sparkEntries = safeData(sparklineRes as PromiseSettledResult<{ data: { created_at: string; amount: number }[] | null }>)
  const sparkMap: Record<string, number> = {}
  sparkEntries.forEach(e => { const day = e.created_at.slice(0, 10); sparkMap[day] = (sparkMap[day] ?? 0) + (Number(e.amount) || 0) })
  const sparkline: SparkDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i)); const day = d.toISOString().slice(0, 10)
    return { day, total: sparkMap[day] ?? 0 }
  })

  const typeEntries = safeData(revenueByTypeRes as PromiseSettledResult<{ data: { wallet_type: string; amount: number }[] | null }>)
  const typeMap: Record<string, number> = {}
  typeEntries.forEach(e => { typeMap[e.wallet_type] = (typeMap[e.wallet_type] ?? 0) + (Number(e.amount) || 0) })
  const revenueByType: RevenueType[] = Object.entries(typeMap).map(([wallet_type, total]) => ({ wallet_type, total })).sort((a, b) => b.total - a.total)

  return {
    totalUsers:     safeCount(totalUsersRes     as PromiseSettledResult<{ count: number | null }>),
    creators:       safeCount(creatorsRes       as PromiseSettledResult<{ count: number | null }>),
    activeLive:     safeCount(activeLiveRes     as PromiseSettledResult<{ count: number | null }>),
    pendingKyc:     safeCount(pendingKycRes     as PromiseSettledResult<{ count: number | null }>),
    revenueToday,
    pendingPayouts: safeCount(pendingPayoutsRes as PromiseSettledResult<{ count: number | null }>),
    totalPosts:     safeCount(totalPostsRes     as PromiseSettledResult<{ count: number | null }>),
    newUsersToday:  safeCount(newUsersTodayRes  as PromiseSettledResult<{ count: number | null }>),
    sparkline,
    revenueByType,
    topCreators: safeData(topCreatorsRes as PromiseSettledResult<{ data: TopCreator[] | null }>) as TopCreator[],
  }
}

/* ── Sparkline SVG ──────────────────────────────────────── */
function Sparkline({ days }: { days: SparkDay[] }) {
  const W = 160; const H = 36
  const max = Math.max(...days.map(d => d.total), 1)
  const barW = Math.floor((W - 3 * (days.length - 1)) / days.length)
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label="7-day revenue" role="img">
      {days.map((d, i) => {
        const barH = Math.max(3, Math.round((d.total / max) * H))
        return (
          <rect key={d.day} x={i * (barW + 3)} y={H - barH} width={barW} height={barH} rx={2}
            fill={i === days.length - 1 ? '#a855f7' : 'rgba(168,85,247,0.25)'}>
            <title>{d.day}: ${d.total.toFixed(2)}</title>
          </rect>
        )
      })}
    </svg>
  )
}

/* ── Stat Card ──────────────────────────────────────────── */
function StatCard({ icon, label, value, sub, href, accentColor }: {
  icon: React.ReactNode; label: string; value: string; sub?: string
  href?: string; accentColor?: string
}) {
  const inner = (
    <div className="stat-card flex flex-col gap-4 h-full">
      <div className="flex items-start justify-between">
        <span className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
        <span style={{ color: accentColor ?? 'var(--color-text-muted)', opacity: 0.7 }}>{icon}</span>
      </div>
      <div>
        <p className="text-3xl font-bold tracking-tight" style={{ color: accentColor ?? 'var(--color-text-primary)' }}>
          {value}
        </p>
        {sub && <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>{sub}</p>}
      </div>
    </div>
  )
  return href
    ? <Link href={href} className="block hover:no-underline">{inner}</Link>
    : inner
}

/* ── Revenue Breakdown bars ─────────────────────────────── */
function RevenueBreakdown({ items }: { items: RevenueType[] }) {
  const TYPE_COLORS: Record<string, string> = {
    subscription: '#a855f7', gift: '#ec4899', tip: '#f59e0b', ppv: '#3b82f6', event: '#06b6d4',
  }
  const total = items.reduce((s, i) => s + i.total, 0) || 1
  if (items.length === 0) return <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>No revenue today</p>
  return (
    <div className="space-y-3">
      {items.map(item => {
        const pct = Math.round((item.total / total) * 100)
        const color = TYPE_COLORS[item.wallet_type] ?? '#555570'
        return (
          <div key={item.wallet_type}>
            <div className="flex justify-between items-center mb-1.5">
              <span className="text-xs capitalize" style={{ color: 'var(--color-text-secondary)' }}>{item.wallet_type}</span>
              <span className="text-xs font-mono" style={{ color: 'var(--color-text-secondary)' }}>
                ${item.total.toFixed(2)} <span style={{ color: 'var(--color-text-muted)' }}>({pct}%)</span>
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full" style={{ background: 'var(--color-glass-300)' }}
              role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-1.5 rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ── Page ───────────────────────────────────────────────── */
export default async function DashboardPage() {
  const data = await fetchDashboardData()
  const weekTotal = data.sparkline.reduce((s, d) => s + d.total, 0)

  const stats = [
    { icon: <UsersIcon size={16} />,      label: 'Total Users',       value: data.totalUsers.toLocaleString(),     sub: `+${data.newUsersToday} today`,  href: '/users' },
    { icon: <BadgeCheckIcon size={16} />, label: 'Creators',           value: data.creators.toLocaleString(),       sub: `${data.totalUsers > 0 ? ((data.creators / data.totalUsers) * 100).toFixed(1) : '0'}% of users`, href: '/creators' },
    { icon: <VideoIcon size={16} />,      label: 'Live Streams',       value: data.activeLive.toLocaleString(),     sub: 'right now',  accentColor: data.activeLive > 0 ? '#3b82f6' : undefined },
    { icon: <ShieldAlertIcon size={16} />,label: 'Pending KYC',        value: data.pendingKyc.toLocaleString(),     sub: 'need review', href: '/kyc/reviews', accentColor: data.pendingKyc > 0 ? '#f59e0b' : undefined },
    { icon: <DollarSignIcon size={16} />, label: 'Revenue Today',      value: `$${data.revenueToday.toFixed(2)}`,  sub: 'platform fees', accentColor: '#22c55e' },
    { icon: <ClockIcon size={16} />,      label: 'Pending Payouts',    value: data.pendingPayouts.toLocaleString(), sub: 'awaiting approval', href: '/payouts', accentColor: data.pendingPayouts > 0 ? '#ef4444' : undefined },
    { icon: <FileTextIcon size={16} />,   label: 'Total Posts',        value: data.totalPosts.toLocaleString(),     sub: 'published', href: '/content' },
    { icon: <UserPlusIcon size={16} />,   label: 'New Users Today',    value: data.newUsersToday.toLocaleString(),  sub: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), href: '/users' },
  ] as const

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          Updated {new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>

      {/* Stat cards */}
      <section aria-label="Platform statistics">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map(s => <StatCard key={s.label} {...s} />)}
        </div>
      </section>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* Sparkline */}
        <section aria-labelledby="spark-heading" className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="spark-heading" className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                7-Day Revenue
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>Platform fees</p>
            </div>
            <TrendingUp size={16} style={{ color: 'var(--color-brand-purple)' }} />
          </div>
          <div className="flex items-end gap-4">
            <Sparkline days={data.sparkline} />
            <div className="text-right">
              <p className="text-xl font-bold" style={{ color: '#22c55e' }}>${weekTotal.toFixed(2)}</p>
              <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>7-day total</p>
            </div>
          </div>
          <div className="flex gap-1 text-[10px]" style={{ color: 'var(--color-text-muted)' }} aria-hidden>
            {data.sparkline.map(d => (
              <span key={d.day} className="flex-1 text-center">
                {new Date(d.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'narrow' })}
              </span>
            ))}
          </div>
        </section>

        {/* Revenue breakdown */}
        <section aria-labelledby="breakdown-heading" className="glass-card p-5 space-y-4">
          <div>
            <h2 id="breakdown-heading" className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              Breakdown
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>By type · today</p>
          </div>
          <RevenueBreakdown items={data.revenueByType} />
        </section>

        {/* Top creators */}
        <section aria-labelledby="top-creators-heading" className="glass-card p-5 space-y-4">
          <div>
            <h2 id="top-creators-heading" className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              Top Creators
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>By payable balance</p>
          </div>

          {data.topCreators.length === 0
            ? <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>No wallets found</p>
            : (
              <ol className="space-y-3">
                {data.topCreators.map((c, idx) => (
                  <li key={c.user_id} className="flex items-center gap-3">
                    <span className="text-xs w-4 text-right shrink-0" style={{ color: 'var(--color-text-muted)' }}>{idx + 1}</span>
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
                    >
                      {c.profiles?.display_name?.[0]?.toUpperCase() ?? '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--color-text-primary)' }}>
                        {c.profiles?.display_name ?? 'Unknown'}
                      </p>
                      {c.profiles?.username && (
                        <p className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
                          @{c.profiles.username}
                        </p>
                      )}
                    </div>
                    <span className="text-sm font-mono shrink-0" style={{ color: '#22c55e' }}>
                      ${Number(c.balance_payable_usd).toFixed(2)}
                    </span>
                  </li>
                ))}
              </ol>
            )
          }

          <Link
            href="/payouts"
            className="block text-center text-xs transition-colors"
            style={{ color: 'var(--color-brand-purple)' }}
          >
            View all payouts →
          </Link>
        </section>
      </div>
    </div>
  )
}
