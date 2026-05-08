import { AccessToken, RoomServiceClient } from 'livekit-server-sdk'

const LIVEKIT_API_URL    = process.env.LIVEKIT_API_URL    ?? ''
const LIVEKIT_WS_URL     = process.env.LIVEKIT_WS_URL     ?? ''
const LIVEKIT_API_KEY    = process.env.LIVEKIT_API_KEY    ?? ''
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET ?? ''

function requireConfig() {
  if (!LIVEKIT_API_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    throw Object.assign(
      new Error('LiveKit is not configured (LIVEKIT_API_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)'),
      { status: 503 },
    )
  }
}

function roomClient(): RoomServiceClient {
  requireConfig()
  return new RoomServiceClient(LIVEKIT_API_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
}

/** Room name for the public live stream: `live-{sessionId}` */
export function publicRoomName(sessionId: string): string {
  return `live-${sessionId}`
}

/** Room name for the private sub-room: `live-{sessionId}-pvt` */
export function privateRoomName(sessionId: string): string {
  return `live-${sessionId}-pvt`
}

export async function createRoom(roomName: string): Promise<void> {
  await roomClient().createRoom({
    name:              roomName,
    emptyTimeout:      300,   // auto-close after 5 min of silence
    maxParticipants:   10_000,
  })
}

export async function endRoom(roomName: string): Promise<void> {
  try {
    await roomClient().deleteRoom(roomName)
  } catch {
    // Room may already be gone (creator disconnected) — not fatal
  }
}

export async function generateCreatorToken(sessionId: string, userId: string): Promise<string> {
  requireConfig()
  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: userId,
    ttl:      '4h',
  })
  at.addGrant({
    roomJoin:        true,
    room:            publicRoomName(sessionId),
    canPublish:      true,
    canSubscribe:    true,
    canPublishData:  true,
    roomAdmin:       true,
  })
  return at.toJwt()
}

export async function generateViewerToken(sessionId: string, userId: string): Promise<string> {
  requireConfig()
  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: userId,
    ttl:      '2h',
  })
  at.addGrant({
    roomJoin:       true,
    room:           publicRoomName(sessionId),
    canPublish:     false,
    canSubscribe:   true,
    canPublishData: false,
  })
  return at.toJwt()
}

export async function generatePrivateRoomToken(sessionId: string, userId: string): Promise<string> {
  requireConfig()
  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: userId,
    ttl:      '2h',
  })
  at.addGrant({
    roomJoin:       true,
    room:           privateRoomName(sessionId),
    canPublish:     false,
    canSubscribe:   true,
    canPublishData: false,
  })
  return at.toJwt()
}

export function livekitWsUrl(): string {
  return LIVEKIT_WS_URL
}
