import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

interface Props {
  params: Promise<{ eventId: string }>
}

async function getEvent(eventId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('events')
    .select(`
      id, title, description, starts_at, ends_at, is_paid, price_credits,
      capacity, registered_count, cover_image_url, status, created_at,
      profiles:creator_id ( username, display_name, avatar_url, is_verified )
    `)
    .eq('id', eventId)
    .eq('status', 'published')
    .single()
  return data
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { eventId } = await params
  const event       = await getEvent(eventId)

  if (!event) return { title: 'Event not found' }

  const e           = event as Record<string, unknown>
  const profile     = (e.profiles as Record<string, unknown>) ?? {}
  const displayName = (profile.display_name as string) || (profile.username as string) || 'Creator'
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'
  const pageUrl     = `${siteUrl}/events/${eventId}`
  const description = (e.description as string) || `${e.title as string} hosted by ${displayName} on liveguys`

  return {
    title:       e.title as string,
    description,
    openGraph: {
      type:        'website',
      url:         pageUrl,
      title:       `${e.title as string} · liveguys`,
      description,
      images:      e.cover_image_url ? [{ url: e.cover_image_url as string, width: 1200, height: 630, alt: e.title as string }] : [],
    },
    twitter: {
      card:        'summary_large_image',
      title:       e.title as string,
      description,
      images:      e.cover_image_url ? [e.cover_image_url as string] : [],
    },
    alternates: { canonical: pageUrl },
  }
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date(iso))
}

export default async function EventPage({ params }: Props) {
  const { eventId } = await params
  const event       = await getEvent(eventId)

  if (!event) notFound()

  const e           = event as Record<string, unknown>
  const profile     = (e.profiles as Record<string, unknown>) ?? {}
  const displayName = (profile.display_name as string) || (profile.username as string) || 'Creator'
  const username    = profile.username as string
  const siteUrl     = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'
  const spotsLeft   = e.capacity != null
    ? Math.max(0, (e.capacity as number) - (e.registered_count as number))
    : null

  const jsonLd = {
    '@context':  'https://schema.org',
    '@type':      'Event',
    name:         e.title,
    description:  e.description ?? undefined,
    startDate:    e.starts_at,
    endDate:      e.ends_at    ?? undefined,
    image:        e.cover_image_url ?? undefined,
    url:          `${siteUrl}/events/${eventId}`,
    eventStatus:  'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    organizer: {
      '@type': 'Person',
      name:    displayName,
      url:     username ? `${siteUrl}/${username}` : undefined,
    },
    offers: e.is_paid ? {
      '@type':       'Offer',
      price:         ((e.price_credits as number) / 100).toFixed(2),
      priceCurrency: 'USD',
      availability:  spotsLeft === 0 ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
    } : {
      '@type': 'Offer',
      price:   '0',
      availability: spotsLeft === 0 ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
    },
    ...(e.capacity != null && { maximumAttendeeCapacity: e.capacity }),
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="max-w-2xl mx-auto px-4 py-8">
        {e.cover_image_url != null && (
          <div className="rounded-xl overflow-hidden mb-6 aspect-video bg-gray-900">
            <img
              src={e.cover_image_url as string}
              alt={e.title as string}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <header className="mb-6">
          <h1 className="text-3xl font-bold mb-2">{e.title as string}</h1>
          <div className="flex items-center gap-3">
            {profile.avatar_url != null && (
              <img
                src={profile.avatar_url as string}
                alt={displayName}
                width={32}
                height={32}
                className="rounded-full w-8 h-8 object-cover"
              />
            )}
            <span className="text-gray-400 text-sm">
              Hosted by{' '}
              {username ? (
                <a href={`/${username}`} className="text-white hover:underline">{displayName}</a>
              ) : (
                <span className="text-white">{displayName}</span>
              )}
            </span>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-4 mb-6 p-4 bg-gray-900 rounded-xl text-sm">
          <div>
            <dt className="text-gray-400 mb-1">Starts</dt>
            <dd className="text-white font-medium">
              <time dateTime={e.starts_at as string}>{formatDate(e.starts_at as string)}</time>
            </dd>
          </div>
          {e.ends_at != null && (
            <div>
              <dt className="text-gray-400 mb-1">Ends</dt>
              <dd className="text-white font-medium">
                <time dateTime={e.ends_at as string}>{formatDate(e.ends_at as string)}</time>
              </dd>
            </div>
          )}
          <div>
            <dt className="text-gray-400 mb-1">Price</dt>
            <dd className="text-white font-medium">
              {e.is_paid ? `${(e.price_credits as number)} credits` : 'Free'}
            </dd>
          </div>
          {e.capacity != null && (
            <div>
              <dt className="text-gray-400 mb-1">Spots</dt>
              <dd className="text-white font-medium">
                {spotsLeft === 0
                  ? <span className="text-red-400">Sold out</span>
                  : <span>{spotsLeft} remaining</span>
                }
              </dd>
            </div>
          )}
        </dl>

        {e.description != null && (
          <section aria-label="About this event" className="mb-6">
            <h2 className="text-lg font-semibold mb-2">About</h2>
            <p className="text-gray-300 leading-relaxed whitespace-pre-line">{e.description as string}</p>
          </section>
        )}

        <p className="text-sm text-gray-500">
          {(e.registered_count as number) ?? 0} people registered
        </p>
      </main>
    </>
  )
}
