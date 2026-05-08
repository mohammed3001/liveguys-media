import { supabase }          from '../lib/supabase'
import { audit }             from '../lib/audit.service'
import { getPlatformConfig } from '../lib/config'

export type EventStatus = 'draft' | 'published' | 'cancelled' | 'ended'

export interface Event {
  id:              string
  creatorId:       string
  title:           string
  description:     string | null
  startsAt:        string
  endsAt:          string | null
  isPaid:          boolean
  priceCredits:    number | null
  capacity:        number | null
  registeredCount: number
  liveSessionId:   string | null
  coverImageUrl:   string | null
  status:          EventStatus
  createdAt:       string
  updatedAt:       string
}

export interface Registration {
  id:            string
  eventId:       string
  userId:        string
  amountCredits: number
  platformCut:   number
  creatorCut:    number
  status:        'registered' | 'cancelled' | 'attended'
  registeredAt:  string
}

function mapEvent(r: Record<string, unknown>): Event {
  return {
    id:              r.id              as string,
    creatorId:       r.creator_id      as string,
    title:           r.title           as string,
    description:     (r.description    as string) ?? null,
    startsAt:        r.starts_at       as string,
    endsAt:          (r.ends_at        as string) ?? null,
    isPaid:          r.is_paid         as boolean,
    priceCredits:    (r.price_credits  as number) ?? null,
    capacity:        (r.capacity       as number) ?? null,
    registeredCount: r.registered_count as number,
    liveSessionId:   (r.live_session_id as string) ?? null,
    coverImageUrl:   (r.cover_image_url as string) ?? null,
    status:          r.status          as EventStatus,
    createdAt:       r.created_at      as string,
    updatedAt:       r.updated_at      as string,
  }
}

function mapRegistration(r: Record<string, unknown>): Registration {
  return {
    id:            r.id             as string,
    eventId:       r.event_id       as string,
    userId:        r.user_id        as string,
    amountCredits: r.amount_credits as number,
    platformCut:   r.platform_cut   as number,
    creatorCut:    r.creator_cut    as number,
    status:        r.status         as Registration['status'],
    registeredAt:  r.registered_at  as string,
  }
}

// ── create ────────────────────────────────────────────────────────────────────

export async function createEvent(params: {
  creatorId:      string
  title:          string
  description?:   string
  startsAt:       string
  endsAt?:        string
  isPaid:         boolean
  priceCredits?:  number
  capacity?:      number
  liveSessionId?: string
  coverImageUrl?: string
}): Promise<Event> {
  const { creatorId, title, description, startsAt, endsAt, isPaid, priceCredits, capacity, liveSessionId, coverImageUrl } = params

  if (isPaid && (!priceCredits || priceCredits <= 0)) {
    throw Object.assign(new Error('Paid events require a positive price'), { status: 422, code: 'PRICE_REQUIRED' })
  }

  const { data, error } = await supabase
    .from('events')
    .insert({
      creator_id:      creatorId,
      title,
      description:     description ?? null,
      starts_at:       startsAt,
      ends_at:         endsAt ?? null,
      is_paid:         isPaid,
      price_credits:   priceCredits ?? null,
      capacity:        capacity ?? null,
      live_session_id: liveSessionId ?? null,
      cover_image_url: coverImageUrl ?? null,
      status:          'draft',
    })
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to create event'), { status: 500 })

  await audit({
    action:     'event.created',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'event',
    targetId:   (data as Record<string, unknown>).id as string,
    after:      { title, isPaid, priceCredits },
  })

  return mapEvent(data as Record<string, unknown>)
}

// ── update ────────────────────────────────────────────────────────────────────

export async function updateEvent(eventId: string, creatorId: string, patch: {
  title?:         string
  description?:   string
  startsAt?:      string
  endsAt?:        string
  isPaid?:        boolean
  priceCredits?:  number
  capacity?:      number
  liveSessionId?: string
  coverImageUrl?: string
  status?:        EventStatus
}): Promise<Event> {
  const { data: existing } = await supabase
    .from('events')
    .select('id, status, creator_id')
    .eq('id', eventId)
    .single()

  if (!existing) throw Object.assign(new Error('Event not found'), { status: 404 })

  const e = existing as Record<string, unknown>
  if (e.creator_id !== creatorId) throw Object.assign(new Error('Forbidden'), { status: 403 })
  if (e.status === 'cancelled' || e.status === 'ended') {
    throw Object.assign(new Error('Cannot update a cancelled or ended event'), { status: 422 })
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.title         !== undefined) updates.title           = patch.title
  if (patch.description   !== undefined) updates.description     = patch.description
  if (patch.startsAt      !== undefined) updates.starts_at       = patch.startsAt
  if (patch.endsAt        !== undefined) updates.ends_at         = patch.endsAt
  if (patch.isPaid        !== undefined) updates.is_paid         = patch.isPaid
  if (patch.priceCredits  !== undefined) updates.price_credits   = patch.priceCredits
  if (patch.capacity      !== undefined) updates.capacity        = patch.capacity
  if (patch.liveSessionId !== undefined) updates.live_session_id = patch.liveSessionId
  if (patch.coverImageUrl !== undefined) updates.cover_image_url = patch.coverImageUrl
  if (patch.status        !== undefined) updates.status          = patch.status

  const { data, error } = await supabase
    .from('events')
    .update(updates)
    .eq('id', eventId)
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to update event'), { status: 500 })

  await audit({
    action:     'event.updated',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'event',
    targetId:   eventId,
    after:      patch,
  })

  return mapEvent(data as Record<string, unknown>)
}

// ── cancel ────────────────────────────────────────────────────────────────────

export async function cancelEvent(eventId: string, actorId: string, isAdmin: boolean): Promise<Event> {
  const { data: existing } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single()

  if (!existing) throw Object.assign(new Error('Event not found'), { status: 404 })

  const e = existing as Record<string, unknown>
  if (!isAdmin && e.creator_id !== actorId) throw Object.assign(new Error('Forbidden'), { status: 403 })
  if (e.status === 'cancelled') throw Object.assign(new Error('Already cancelled'), { status: 409 })

  const { data, error } = await supabase
    .from('events')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', eventId)
    .select('*')
    .single()

  if (error || !data) throw Object.assign(new Error('Failed to cancel event'), { status: 500 })

  await audit({
    action:     'event.cancelled',
    actorType:  isAdmin ? 'admin' : 'user',
    actorId:    actorId,
    targetType: 'event',
    targetId:   eventId,
  })

  return mapEvent(data as Record<string, unknown>)
}

// ── get / list ────────────────────────────────────────────────────────────────

export async function getEvent(eventId: string): Promise<Event> {
  const { data } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single()

  if (!data) throw Object.assign(new Error('Event not found'), { status: 404 })
  return mapEvent(data as Record<string, unknown>)
}

export async function listEvents(params: {
  cursor?:    string
  limit?:     number
  creatorId?: string
  status?:    EventStatus
}): Promise<{ items: Event[]; nextCursor: string | null; hasMore: boolean }> {
  const { cursor, limit = 20, creatorId, status = 'published' } = params
  const cap = Math.min(limit, 100)

  let q = supabase
    .from('events')
    .select('*')
    .eq('status', status)
    .order('starts_at', { ascending: true })
    .limit(cap + 1)

  if (creatorId) q = q.eq('creator_id', creatorId)
  if (cursor)    q = q.gt('starts_at', cursor)

  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const rows    = (data ?? []) as Record<string, unknown>[]
  const hasMore = rows.length > cap
  const page    = rows.slice(0, cap)

  return {
    items:      page.map(mapEvent),
    nextCursor: hasMore && page.length > 0 ? page[page.length - 1].starts_at as string : null,
    hasMore,
  }
}

// ── register ──────────────────────────────────────────────────────────────────

export async function registerForEvent(userId: string, eventId: string): Promise<Registration> {
  const feePct = await getPlatformConfig('platform.event_fee_pct')

  const { data, error } = await supabase.rpc('register_event', {
    p_user_id:          userId,
    p_event_id:         eventId,
    p_platform_fee_pct: feePct,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const result = data as Record<string, unknown>

  switch (result.status) {
    case 'EVENT_NOT_FOUND':
      throw Object.assign(new Error('Event not found'), { status: 404 })
    case 'EVENT_NOT_PUBLISHED':
      throw Object.assign(new Error('Event is not available for registration'), { status: 422, code: 'EVENT_NOT_PUBLISHED' })
    case 'SELF_REGISTER':
      throw Object.assign(new Error('You cannot register for your own event'), { status: 422, code: 'SELF_REGISTER' })
    case 'CAPACITY_FULL':
      throw Object.assign(new Error('Event is at full capacity'), { status: 422, code: 'CAPACITY_FULL' })
    case 'ALREADY_REGISTERED':
      throw Object.assign(new Error('Already registered for this event'), { status: 409, code: 'ALREADY_REGISTERED' })
    case 'INSUFFICIENT_BALANCE':
      throw Object.assign(new Error('Insufficient credits'), { status: 422, code: 'INSUFFICIENT_BALANCE' })
  }

  await audit({
    action:     'event.registration.created',
    actorType:  'user',
    actorId:    userId,
    targetType: 'event',
    targetId:   eventId,
    after: {
      registrationId: result.registrationId,
      isPaid:         result.isPaid,
      priceCredits:   result.priceCredits,
    },
  })

  const { data: reg } = await supabase
    .from('event_registrations')
    .select('*')
    .eq('id', result.registrationId as string)
    .single()

  if (!reg) throw Object.assign(new Error('Registration record missing'), { status: 500 })
  return mapRegistration(reg as Record<string, unknown>)
}

// ── cancel registration ───────────────────────────────────────────────────────

export async function cancelRegistration(userId: string, eventId: string): Promise<Registration> {
  const { data: reg } = await supabase
    .from('event_registrations')
    .select('*')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .single()

  if (!reg) throw Object.assign(new Error('Registration not found'), { status: 404 })

  const r = reg as Record<string, unknown>
  if (r.status === 'cancelled') throw Object.assign(new Error('Already cancelled'), { status: 409 })

  const { data: updated, error } = await supabase
    .from('event_registrations')
    .update({ status: 'cancelled' })
    .eq('id', r.id as string)
    .select('*')
    .single()

  if (error || !updated) throw Object.assign(new Error('Failed to cancel registration'), { status: 500 })

  // Decrement counter (best-effort — fire-and-forget)
  void supabase.rpc('decrement_event_registered_count' as never, { p_event_id: eventId } as never)

  await audit({
    action:     'event.registration.cancelled',
    actorType:  'user',
    actorId:    userId,
    targetType: 'event',
    targetId:   eventId,
  })

  return mapRegistration(updated as Record<string, unknown>)
}

// ── check access ──────────────────────────────────────────────────────────────

export async function checkEventAccess(userId: string, eventId: string): Promise<boolean> {
  const { data: event } = await supabase
    .from('events')
    .select('is_paid, creator_id')
    .eq('id', eventId)
    .single()

  if (!event) return false

  const e = event as Record<string, unknown>
  if (e.creator_id === userId) return true
  if (!e.is_paid) return true

  const { data } = await supabase
    .from('event_registrations')
    .select('id')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .eq('status', 'registered')
    .limit(1)
    .maybeSingle()

  return data != null
}

// ── list registrations (for creator/admin) ────────────────────────────────────

export async function listRegistrations(eventId: string, callerId: string, isAdmin: boolean): Promise<Registration[]> {
  const { data: event } = await supabase
    .from('events')
    .select('creator_id')
    .eq('id', eventId)
    .single()

  if (!event) throw Object.assign(new Error('Event not found'), { status: 404 })

  if (!isAdmin && (event as Record<string, unknown>).creator_id !== callerId) {
    throw Object.assign(new Error('Forbidden'), { status: 403 })
  }

  const { data, error } = await supabase
    .from('event_registrations')
    .select('*')
    .eq('event_id', eventId)
    .order('registered_at', { ascending: false })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapRegistration(r as Record<string, unknown>))
}
