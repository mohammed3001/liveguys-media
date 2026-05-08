import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Calendar, Users, Tag, ChevronRight } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Events',
  description: 'Browse upcoming and past events from creators on liveguys.',
}

interface EventRow {
  id:               string
  title:            string
  description:      string | null
  starts_at:        string
  ends_at:          string | null
  is_paid:          boolean
  price_credits:    number | null
  capacity:         number | null
  registered_count: number
  cover_image_url:  string | null
  status:           string
  creator_id:       string
  profiles: {
    username:     string
    display_name: string
    avatar_url:   string | null
    is_verified:  boolean
  } | null
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso))
}

function isUpcoming(starts_at: string): boolean {
  return new Date(starts_at) > new Date()
}

const GRADIENTS = [
  'linear-gradient(135deg, #7c3aed, #ec4899)',
  'linear-gradient(135deg, #0ea5e9, #6366f1)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #10b981, #3b82f6)',
]
function bg(id: string) { return GRADIENTS[id.charCodeAt(0) % GRADIENTS.length]! }

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>
}) {
  const params  = await searchParams
  const page    = Math.max(1, Number(params.page ?? 1))
  const limit   = 20
  const offset  = (page - 1) * limit
  const tab     = params.tab ?? 'upcoming'

  const supabase = await createClient()

  const now = new Date().toISOString()

  let query = supabase
    .from('events')
    .select(
      `id, title, description, starts_at, ends_at, is_paid, price_credits,
       capacity, registered_count, cover_image_url, status, creator_id,
       profiles:creator_id(username, display_name, avatar_url, is_verified)`,
      { count: 'exact' }
    )
    .eq('status', 'published')
    .order('starts_at', { ascending: tab === 'upcoming' })
    .range(offset, offset + limit - 1)

  if (tab === 'upcoming') query = query.gte('starts_at', now)
  if (tab === 'past')     query = query.lt('starts_at', now)

  const { data, count } = await query
  const events     = (data ?? []) as unknown as EventRow[]
  const totalPages = Math.ceil((count ?? 0) / limit)

  const TABS = [
    { label: 'Upcoming', value: 'upcoming' },
    { label: 'Past',     value: 'past' },
  ]

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-6 pt-20 pb-24">

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-1">Events</h1>
        <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
          Live events, Q&amp;As, and exclusive sessions from creators
        </p>
      </div>

      {/* Tabs */}
      <nav className="flex gap-1 mb-8" aria-label="Event filter">
        {TABS.map(t => {
          const active = tab === t.value
          return (
            <Link
              key={t.value}
              href={`?tab=${t.value}`}
              className="px-4 py-2 rounded-xl text-sm font-medium transition-colors"
              style={active
                ? { background: 'rgba(168,85,247,0.15)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.3)' }
                : { color: 'var(--color-text-secondary)' }}
            >
              {t.label}
            </Link>
          )
        })}
      </nav>

      {/* Events list */}
      {events.length === 0 ? (
        <div className="text-center py-24" style={{ color: 'var(--color-text-muted)' }}>
          <Calendar size={40} className="mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No {tab} events</p>
          <p className="text-sm mt-1">
            {tab === 'upcoming' ? 'Check back soon for new events' : 'No past events found'}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" role="list">
          {events.map(event => {
            const profile  = event.profiles
            const upcoming = isUpcoming(event.starts_at)
            const soldOut  = event.capacity != null && event.registered_count >= event.capacity
            const spotsLeft = event.capacity != null
              ? Math.max(0, event.capacity - event.registered_count)
              : null

            return (
              <li key={event.id}>
                <article className="glass rounded-xl overflow-hidden flex flex-col h-full transition-transform duration-200 hover:-translate-y-0.5"
                  style={{ borderColor: upcoming ? 'rgba(168,85,247,0.2)' : 'var(--color-glass-border)' }}>

                  {/* Cover */}
                  <div className="relative aspect-video" style={{ background: bg(event.id) }}>
                    {event.cover_image_url ? (
                      <img
                        src={event.cover_image_url}
                        alt={event.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center"
                        style={{ background: bg(event.id) }}
                      >
                        <Calendar size={32} className="text-white/30" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />

                    {/* Badges */}
                    <div className="absolute top-3 left-3 flex gap-2">
                      {upcoming && (
                        <span
                          className="text-[10px] font-bold px-2 py-1 rounded-full"
                          style={{ background: 'rgba(168,85,247,0.8)', color: 'white' }}
                        >
                          Upcoming
                        </span>
                      )}
                      {event.is_paid && (
                        <span
                          className="text-[10px] font-bold px-2 py-1 rounded-full"
                          style={{ background: 'rgba(245,158,11,0.8)', color: 'white' }}
                        >
                          <Tag size={8} className="inline mr-0.5" />
                          Paid
                        </span>
                      )}
                    </div>

                    {soldOut && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                        <span className="text-sm font-bold text-red-400">SOLD OUT</span>
                      </div>
                    )}
                  </div>

                  {/* Content */}
                  <div className="p-4 flex flex-col flex-1 gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white line-clamp-2 mb-1">{event.title}</h2>
                      {event.description && (
                        <p className="text-xs line-clamp-2" style={{ color: 'var(--color-text-muted)' }}>
                          {event.description}
                        </p>
                      )}
                    </div>

                    {/* Meta */}
                    <div className="flex flex-col gap-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      <span className="flex items-center gap-1.5">
                        <Calendar size={11} />
                        <time dateTime={event.starts_at}>{formatDate(event.starts_at)}</time>
                      </span>
                      {event.registered_count > 0 && (
                        <span className="flex items-center gap-1.5">
                          <Users size={11} />
                          {event.registered_count.toLocaleString()} registered
                          {spotsLeft !== null && (
                            <span style={{ color: spotsLeft < 10 ? '#ef4444' : 'inherit' }}>
                              · {spotsLeft} spots left
                            </span>
                          )}
                        </span>
                      )}
                      {event.is_paid && event.price_credits != null && (
                        <span className="text-yellow-400 font-medium">
                          {event.price_credits.toLocaleString()} credits
                        </span>
                      )}
                    </div>

                    {/* Creator */}
                    {profile && (
                      <Link href={`/${profile.username}`} className="flex items-center gap-2 group mt-auto pt-2 border-t" style={{ borderColor: 'var(--color-glass-border)' }}>
                        {profile.avatar_url ? (
                          <img src={profile.avatar_url} alt={profile.display_name} width={24} height={24} className="w-6 h-6 rounded-full object-cover" />
                        ) : (
                          <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0" style={{ background: bg(event.creator_id) }}>
                            {profile.display_name?.[0]?.toUpperCase() ?? '?'}
                          </div>
                        )}
                        <span className="text-xs font-medium truncate group-hover:text-white transition-colors" style={{ color: 'var(--color-text-muted)' }}>
                          {profile.display_name}
                        </span>
                      </Link>
                    )}

                    {/* CTA */}
                    <Link
                      href={`/events/${event.id}`}
                      className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-lg text-sm font-semibold mt-1 transition-opacity"
                      style={
                        soldOut
                          ? { background: 'var(--color-glass-200)', color: 'var(--color-text-muted)' }
                          : upcoming
                            ? { background: 'linear-gradient(135deg, #a855f7, #ec4899)', color: 'white' }
                            : { background: 'var(--color-glass-200)', color: 'var(--color-text-secondary)' }
                      }
                    >
                      {soldOut ? 'Sold out' : upcoming ? 'Register' : 'View event'}
                      {!soldOut && <ChevronRight size={13} />}
                    </Link>
                  </div>
                </article>
              </li>
            )
          })}
        </ul>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-10 text-sm" style={{ color: 'var(--color-text-muted)' }}>
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={`?${new URLSearchParams({ ...params, page: String(page - 1) })}`}
                className="btn-glass px-4 py-2 text-sm">Previous</Link>
            )}
            {page < totalPages && (
              <Link href={`?${new URLSearchParams({ ...params, page: String(page + 1) })}`}
                className="btn-glass px-4 py-2 text-sm">Next</Link>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
