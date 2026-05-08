import { randomUUID }    from 'node:crypto'
import { supabase }      from '../lib/supabase'
import { audit }         from '../lib/audit.service'
import { upsertStream, deleteStream } from '../lib/search'
import { enqueueForSegment } from '../notifications/notification.service'
import {
  createRoom,
  endRoom,
  publicRoomName,
  privateRoomName,
} from './livekit.service'

export type SessionStatus = 'pending' | 'live' | 'ended'

export interface LiveSession {
  id:                      string
  creatorId:               string
  title:                   string
  status:                  SessionStatus
  roomName:                string
  isPrivate:               boolean
  privateThresholdCredits: number
  viewerCount:             number
  peakViewerCount:         number
  totalGiftsCredits:       number
  startedAt:               string | null
  endedAt:                 string | null
  createdAt:               string
}

function mapRow(r: Record<string, unknown>): LiveSession {
  return {
    id:                      r.id                        as string,
    creatorId:               r.creator_id                as string,
    title:                   r.title                     as string,
    status:                  r.status                    as SessionStatus,
    roomName:                r.room_name                 as string,
    isPrivate:               r.is_private                as boolean,
    privateThresholdCredits: r.private_threshold_credits as number,
    viewerCount:             r.viewer_count              as number,
    peakViewerCount:         r.peak_viewer_count         as number,
    totalGiftsCredits:       r.total_gifts_credits       as number,
    startedAt:               r.started_at                as string | null,
    endedAt:                 r.ended_at                  as string | null,
    createdAt:               r.created_at                as string,
  }
}

// ── createSession ─────────────────────────────────────────────────────────────

export async function createSession(params: {
  creatorId:               string
  title:                   string
  isPrivate?:              boolean
  privateThresholdCredits?: number
}): Promise<LiveSession> {
  const { creatorId, title, isPrivate = false, privateThresholdCredits = 0 } = params

  if (isPrivate && privateThresholdCredits <= 0) {
    throw Object.assign(
      new Error('Private sessions require a threshold > 0 credits'),
      { status: 422 },
    )
  }

  const id       = randomUUID()
  const roomName = publicRoomName(id)

  const { data, error } = await supabase
    .from('live_sessions')
    .insert({
      id,
      creator_id:               creatorId,
      title,
      room_name:                roomName,
      livekit_room_name:        roomName,
      is_private:               isPrivate,
      private_threshold_credits: privateThresholdCredits,
    })
    .select('*')
    .single()

  if (error || !data) throw new Error(`Failed to create session: ${error?.message}`)

  await audit({
    action:     'stream.session_created',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'live_session',
    targetId:   id,
    after:      { title, isPrivate, privateThresholdCredits },
  })

  return mapRow(data as Record<string, unknown>)
}

// ── startSession ──────────────────────────────────────────────────────────────

export async function startSession(sessionId: string, creatorId: string): Promise<LiveSession> {
  const { data: session, error: fetchErr } = await supabase
    .from('live_sessions')
    .select('*')
    .eq('id', sessionId)
    .single()

  if (fetchErr || !session) {
    throw Object.assign(new Error('Session not found'), { status: 404 })
  }

  const s = session as Record<string, unknown>

  if (s.creator_id !== creatorId) {
    throw Object.assign(new Error('Only the session creator can start this stream'), { status: 403 })
  }
  if (s.status !== 'pending') {
    throw Object.assign(
      new Error(`Cannot start a session with status '${s.status}'`),
      { status: 422 },
    )
  }

  // Create public room + private sub-room (if applicable)
  await createRoom(s.room_name as string)
  if (s.is_private) {
    await createRoom(privateRoomName(sessionId))
  }

  const { data: updated, error: updateErr } = await supabase
    .from('live_sessions')
    .update({ status: 'live', started_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', sessionId)
    .select('*')
    .single()

  if (updateErr || !updated) throw new Error('Failed to update session status')

  await audit({
    action:     'stream.session_started',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'live_session',
    targetId:   sessionId,
    before:     { status: 'pending' },
    after:      { status: 'live' },
  })

  // Index the live stream — fire-and-forget
  const { data: profile } = await supabase
    .from('profiles')
    .select('username, display_name')
    .eq('user_id', creatorId)
    .single()

  upsertStream({
    id:                   sessionId,
    title:                s.title as string,
    creator_id:           creatorId,
    creator_username:     profile?.username     ?? '',
    creator_display_name: profile?.display_name ?? '',
    viewer_count:         0,
    started_at:           new Date().toISOString(),
  })

  // Fire-and-forget: notify all followers that creator went live
  enqueueForSegment({
    segment:  `followers_of:${creatorId}`,
    type:     'stream_live',
    data:     { actor: creatorId, sessionId },
    adminId:  creatorId,
  }).catch(() => {})

  return mapRow(updated as Record<string, unknown>)
}

// ── endSession ────────────────────────────────────────────────────────────────

export async function endSession(sessionId: string, creatorId: string): Promise<LiveSession> {
  const { data: session, error: fetchErr } = await supabase
    .from('live_sessions')
    .select('*')
    .eq('id', sessionId)
    .single()

  if (fetchErr || !session) {
    throw Object.assign(new Error('Session not found'), { status: 404 })
  }

  const s = session as Record<string, unknown>

  if (s.creator_id !== creatorId) {
    throw Object.assign(new Error('Only the session creator can end this stream'), { status: 403 })
  }
  if (s.status !== 'live') {
    throw Object.assign(
      new Error(`Cannot end a session with status '${s.status}'`),
      { status: 422 },
    )
  }

  // Terminate LiveKit rooms (non-fatal if already gone)
  await Promise.all([
    endRoom(s.room_name as string),
    ...(s.is_private ? [endRoom(privateRoomName(sessionId))] : []),
  ])

  const { data: updated, error: updateErr } = await supabase
    .from('live_sessions')
    .update({
      status:       'ended',
      ended_at:     new Date().toISOString(),
      viewer_count: 0,
      updated_at:   new Date().toISOString(),
    })
    .eq('id', sessionId)
    .select('*')
    .single()

  if (updateErr || !updated) throw new Error('Failed to update session status')

  await audit({
    action:     'stream.session_ended',
    actorType:  'user',
    actorId:    creatorId,
    targetType: 'live_session',
    targetId:   sessionId,
    before:     { status: 'live' },
    after:      { status: 'ended' },
  })

  // Remove from search index when stream ends
  deleteStream(sessionId)

  return mapRow(updated as Record<string, unknown>)
}

// ── getSession ────────────────────────────────────────────────────────────────

export async function getSession(sessionId: string): Promise<LiveSession & { creator: unknown }> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select(`
      *,
      profiles:creator_id ( display_name, username, avatar_url, is_verified )
    `)
    .eq('id', sessionId)
    .single()

  if (error || !data) throw Object.assign(new Error('Session not found'), { status: 404 })

  const row = data as Record<string, unknown>
  return { ...mapRow(row), creator: row.profiles }
}

// ── listLiveSessions ──────────────────────────────────────────────────────────

export async function listLiveSessions(params: {
  cursor?: string
  limit?:  number
}): Promise<{ items: (LiveSession & { creator: unknown })[]; nextCursor: string | null; hasMore: boolean }> {
  const { cursor, limit = 20 } = params

  let q = supabase
    .from('live_sessions')
    .select(`
      *,
      profiles:creator_id ( display_name, username, avatar_url, is_verified )
    `)
    .eq('status', 'live')
    .order('viewer_count', { ascending: false })
    .order('created_at',   { ascending: false })
    .limit(limit + 1)

  if (cursor) {
    q = q.lt('created_at', cursor)
  }

  const { data, error } = await q
  if (error) throw new Error(error.message)

  const rows    = data ?? []
  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)

  return {
    items:      page.map(r => ({ ...mapRow(r as Record<string, unknown>), creator: (r as Record<string, unknown>).profiles })),
    nextCursor: hasMore && page.length > 0 ? (page[page.length - 1] as Record<string, unknown>).created_at as string : null,
    hasMore,
  }
}
