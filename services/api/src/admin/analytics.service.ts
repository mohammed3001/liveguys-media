import { supabase } from '../lib/supabase'

export type Granularity = 'day' | 'week' | 'month'

// ── Revenue chart ─────────────────────────────────────────────────────────────

export interface RevenuePoint {
  period:        string
  grossRevenue:  number
  platformFee:   number
  netToCreators: number
  transactions:  number
}

export interface RevenueSummary {
  series:       RevenuePoint[]
  totals:       { grossRevenue: number; platformFee: number; netToCreators: number; transactions: number }
  granularity:  Granularity
  from:         string
  to:           string
}

export async function getRevenueSummary(params: {
  from:        string
  to:          string
  granularity: Granularity
}): Promise<RevenueSummary> {
  const { from, to, granularity } = params

  // Map granularity to postgres date_trunc key
  const trunc = granularity === 'week' ? 'week' : granularity === 'month' ? 'month' : 'day'

  // Ledger credits only (debit rows have no platform_fee)
  const { data, error } = await supabase.rpc('admin_revenue_series', {
    p_from:  from,
    p_to:    to,
    p_trunc: trunc,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const rows = (data ?? []) as Array<{
    period:         string
    gross_revenue:  number
    platform_fee:   number
    net_to_creators: number
    transactions:   number
  }>

  const series: RevenuePoint[] = rows.map(r => ({
    period:        r.period,
    grossRevenue:  Number(r.gross_revenue),
    platformFee:   Number(r.platform_fee),
    netToCreators: Number(r.net_to_creators),
    transactions:  Number(r.transactions),
  }))

  const totals = series.reduce(
    (acc, r) => ({
      grossRevenue:  acc.grossRevenue  + r.grossRevenue,
      platformFee:   acc.platformFee   + r.platformFee,
      netToCreators: acc.netToCreators + r.netToCreators,
      transactions:  acc.transactions  + r.transactions,
    }),
    { grossRevenue: 0, platformFee: 0, netToCreators: 0, transactions: 0 }
  )

  return { series, totals, granularity, from, to }
}

// ── Revenue breakdown by type ─────────────────────────────────────────────────

export interface RevenueBreakdown {
  subscriptions: number
  gifts:         number
  tips:          number
  ppv:           number
  events:        number
  ads:           number
}

export async function getRevenueBreakdown(params: {
  from: string
  to:   string
}): Promise<RevenueBreakdown> {
  const { from, to } = params

  const { data, error } = await supabase
    .from('ledger_entries')
    .select('type, platform_fee')
    .eq('direction', 'credit')
    .gte('created_at', from)
    .lte('created_at', to)

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const breakdown: RevenueBreakdown = { subscriptions: 0, gifts: 0, tips: 0, ppv: 0, events: 0, ads: 0 }

  for (const row of (data ?? []) as Array<{ type: string; platform_fee: number }>) {
    const fee = Number(row.platform_fee ?? 0)
    if (row.type === 'subscription')  breakdown.subscriptions += fee
    else if (row.type === 'gift')     breakdown.gifts         += fee
    else if (row.type === 'tip')      breakdown.tips          += fee
    else if (row.type === 'ppv')      breakdown.ppv           += fee
    else if (row.type === 'event')    breakdown.events        += fee
    else if (row.type === 'ad')       breakdown.ads           += fee
  }

  return breakdown
}

// ── Creator analytics ─────────────────────────────────────────────────────────

export interface CreatorAnalytics {
  creatorId:        string
  displayName:      string
  username:         string
  avatarUrl:        string | null
  earnings: {
    total:         number
    subscriptions: number
    gifts:         number
    tips:          number
    ppv:           number
    events:        number
  }
  subscribers: {
    active:  number
    new:     number
    churned: number
  }
  engagement: {
    totalPosts:    number
    totalLikes:    number
    totalComments: number
    totalViews:    number
    avgEngagement: number
  }
  streams: {
    total:        number
    totalMinutes: number
    peakViewers:  number
  }
}

export async function getCreatorAnalytics(params: {
  creatorId: string
  from:      string
  to:        string
}): Promise<CreatorAnalytics> {
  const { creatorId, from, to } = params

  const [profileRes, earningsRes, subsRes, postsRes, streamsRes] = await Promise.all([
    // Profile
    supabase
      .from('profiles')
      .select('display_name, username, avatar_url')
      .eq('id', creatorId)
      .single(),

    // Earnings from ledger (credits to this creator)
    supabase
      .from('ledger_entries')
      .select('type, amount, platform_fee')
      .eq('direction', 'credit')
      .eq('user_id', creatorId)
      .gte('created_at', from)
      .lte('created_at', to),

    // Subscriber counts
    supabase
      .from('subscriptions')
      .select('status, created_at, cancelled_at')
      .eq('creator_id', creatorId),

    // Posts engagement
    supabase
      .from('posts')
      .select('like_count, comment_count, view_count, created_at')
      .eq('creator_id', creatorId)
      .is('deleted_at', null),

    // Streams
    supabase
      .from('stream_sessions')
      .select('peak_viewer_count, ended_at, started_at')
      .eq('creator_id', creatorId)
      .gte('started_at', from)
      .lte('started_at', to),
  ])

  if (profileRes.error || !profileRes.data) {
    throw Object.assign(new Error('Creator not found'), { status: 404 })
  }

  const profile = profileRes.data as Record<string, unknown>

  // Earnings
  const ledgerRows = (earningsRes.data ?? []) as Array<{ type: string; amount: number; platform_fee: number }>
  const earnings = { total: 0, subscriptions: 0, gifts: 0, tips: 0, ppv: 0, events: 0 }
  for (const row of ledgerRows) {
    const net = Number(row.amount) - Number(row.platform_fee ?? 0)
    earnings.total += net
    if (row.type === 'subscription')  earnings.subscriptions += net
    else if (row.type === 'gift')     earnings.gifts         += net
    else if (row.type === 'tip')      earnings.tips          += net
    else if (row.type === 'ppv')      earnings.ppv           += net
    else if (row.type === 'event')    earnings.events        += net
  }

  // Subscribers
  const allSubs = (subsRes.data ?? []) as Array<{ status: string; created_at: string; cancelled_at: string | null }>
  const activeCount  = allSubs.filter(s => s.status === 'active').length
  const newCount     = allSubs.filter(s => s.created_at >= from && s.created_at <= to).length
  const churnedCount = allSubs.filter(s => s.cancelled_at && s.cancelled_at >= from && s.cancelled_at <= to).length

  // Posts engagement (all-time totals for posts that exist)
  const postRows = (postsRes.data ?? []) as Array<{ like_count: number; comment_count: number; view_count: number }>
  const totalPosts    = postRows.length
  const totalLikes    = postRows.reduce((s, p) => s + Number(p.like_count ?? 0), 0)
  const totalComments = postRows.reduce((s, p) => s + Number(p.comment_count ?? 0), 0)
  const totalViews    = postRows.reduce((s, p) => s + Number(p.view_count ?? 0), 0)
  const avgEngagement = totalViews > 0 ? ((totalLikes + totalComments) / totalViews) * 100 : 0

  // Streams
  const streamRows = (streamsRes.data ?? []) as Array<{ peak_viewer_count: number; started_at: string; ended_at: string | null }>
  const totalStreams  = streamRows.length
  const peakViewers  = streamRows.reduce((m, s) => Math.max(m, Number(s.peak_viewer_count ?? 0)), 0)
  const totalMinutes = streamRows.reduce((s, r) => {
    if (!r.ended_at) return s
    const diffMs = new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()
    return s + Math.floor(diffMs / 60000)
  }, 0)

  return {
    creatorId,
    displayName: profile.display_name as string,
    username:    profile.username     as string,
    avatarUrl:   (profile.avatar_url  as string) ?? null,
    earnings,
    subscribers: { active: activeCount, new: newCount, churned: churnedCount },
    engagement:  { totalPosts, totalLikes, totalComments, totalViews, avgEngagement: Math.round(avgEngagement * 100) / 100 },
    streams:     { total: totalStreams, totalMinutes, peakViewers },
  }
}

// ── Top creators leaderboard ──────────────────────────────────────────────────

export interface CreatorLeaderboardEntry {
  rank:         number
  creatorId:    string
  displayName:  string
  username:     string
  avatarUrl:    string | null
  earnings:     number
  subscribers:  number
}

export async function getTopCreators(params: {
  from:  string
  to:    string
  limit: number
}): Promise<CreatorLeaderboardEntry[]> {
  const { from, to, limit } = params

  const { data, error } = await supabase.rpc('admin_top_creators', {
    p_from:  from,
    p_to:    to,
    p_limit: Math.min(limit, 100),
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  return ((data ?? []) as Array<{
    rank:          number
    creator_id:    string
    display_name:  string
    username:      string
    avatar_url:    string | null
    earnings:      number
    subscribers:   number
  }>).map(r => ({
    rank:        r.rank,
    creatorId:   r.creator_id,
    displayName: r.display_name,
    username:    r.username,
    avatarUrl:   r.avatar_url,
    earnings:    Number(r.earnings),
    subscribers: Number(r.subscribers),
  }))
}
