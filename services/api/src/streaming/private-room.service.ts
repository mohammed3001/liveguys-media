import { supabase }                  from '../lib/supabase'
import { audit }                     from '../lib/audit.service'
import { generatePrivateRoomToken }  from './livekit.service'

export type PrivateAccessStatus =
  | 'ACCESS_GRANTED'
  | 'ACCESS_ALREADY_GRANTED'
  | 'INSUFFICIENT_CONTRIBUTIONS'
  | 'SESSION_NOT_FOUND'
  | 'SESSION_NOT_LIVE'
  | 'NOT_PRIVATE'

export interface PrivateAccessResult {
  status:               PrivateAccessStatus
  token?:               string
  url?:                 string
  creditsContributed?:  number
  thresholdCredits?:    number
}

// ── requestPrivateAccess ──────────────────────────────────────────────────────
// Calls check_and_grant_private_access RPC which evaluates the threshold and
// grants 2-hour access atomically.
// On access (new or existing), generates a LiveKit token for the private room.

export async function requestPrivateAccess(
  sessionId: string,
  userId:    string,
): Promise<PrivateAccessResult> {
  const { data, error } = await supabase.rpc('check_and_grant_private_access', {
    p_session_id: sessionId,
    p_user_id:    userId,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const status = data as PrivateAccessStatus

  if (status === 'SESSION_NOT_FOUND') {
    throw Object.assign(new Error('Session not found'), { status: 404 })
  }
  if (status === 'SESSION_NOT_LIVE') {
    throw Object.assign(new Error('Private room is only available during a live session'), { status: 422 })
  }
  if (status === 'NOT_PRIVATE') {
    throw Object.assign(new Error('This session does not have a private room'), { status: 422 })
  }

  if (status === 'INSUFFICIENT_CONTRIBUTIONS') {
    // Return progress so the client can show how close the viewer is
    const progress = await getContributionProgress(sessionId, userId)
    return {
      status,
      creditsContributed: progress.contributed,
      thresholdCredits:   progress.threshold,
    }
  }

  // ACCESS_GRANTED or ACCESS_ALREADY_GRANTED — issue LiveKit token
  const token = await generatePrivateRoomToken(sessionId, userId)

  if (status === 'ACCESS_GRANTED') {
    await audit({
      action:     'stream.private_access_granted',
      actorType:  'user',
      actorId:    userId,
      targetType: 'live_session',
      targetId:   sessionId,
    })
  }

  return {
    status,
    token,
    url: process.env.LIVEKIT_WS_URL ?? '',
  }
}

// ── getContributionProgress ───────────────────────────────────────────────────

async function getContributionProgress(
  sessionId: string,
  userId:    string,
): Promise<{ contributed: number; threshold: number }> {
  const [{ data: access }, { data: session }] = await Promise.all([
    supabase
      .from('private_room_access')
      .select('credits_contributed')
      .eq('session_id', sessionId)
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('live_sessions')
      .select('private_threshold_credits')
      .eq('id', sessionId)
      .single(),
  ])

  return {
    contributed: (access as Record<string, unknown> | null)?.credits_contributed as number ?? 0,
    threshold:   (session as Record<string, unknown> | null)?.private_threshold_credits as number ?? 0,
  }
}

// ── getAccessLog (admin) ──────────────────────────────────────────────────────

export async function getAccessLog(sessionId: string): Promise<unknown[]> {
  const { data, error } = await supabase
    .from('private_room_access')
    .select(`
      user_id, credits_contributed, access_granted_at, access_expires_at,
      profiles:user_id ( display_name, username, avatar_url )
    `)
    .eq('session_id', sessionId)
    .order('credits_contributed', { ascending: false })

  if (error) throw new Error(error.message)
  return data ?? []
}
