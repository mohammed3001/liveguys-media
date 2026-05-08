import { supabase }        from '../lib/supabase'
import { audit }           from '../lib/audit.service'
import { enqueueForUser }  from '../notifications/notification.service'

// ── Types ─────────────────────────────────────────────────────────────────────

export type MessageContentType = 'text' | 'image' | 'audio' | 'video'

export interface Conversation {
  id:                  string
  createdAt:           string
  updatedAt:           string
  lastMessageAt:       string | null
  lastMessagePreview:  string | null
  otherParticipant:    { id: string; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean }
  unreadCount:         number
  isMuted:             boolean
}

export interface Message {
  id:             string
  conversationId: string
  senderId:       string
  contentType:    MessageContentType
  body:           string | null
  mediaAssetId:   string | null
  mediaUrl:       string | null
  isDeleted:      boolean
  createdAt:      string
  status:         { deliveredAt: string | null; readAt: string | null } | null
}

function clientError(message: string, status = 422): never {
  throw Object.assign(new Error(message), { status })
}

// ── getOrCreateConversation ───────────────────────────────────────────────────

export async function getOrCreateConversation(
  userId:         string,
  otherUserId:    string,
): Promise<{ conversationId: string; created: boolean }> {
  if (userId === otherUserId) clientError('Cannot start a conversation with yourself')

  // Check that the other user exists and is not banned
  const { data: other } = await supabase
    .from('users')
    .select('id, is_active')
    .eq('id', otherUserId)
    .single()

  if (!other) clientError('User not found', 404)
  if (!(other as Record<string, unknown>).is_active) clientError('This user is not available', 422)

  const { data, error } = await supabase.rpc('find_or_create_conversation', {
    p_user_a: userId,
    p_user_b: otherUserId,
  })

  if (error || !data) throw new Error(`Failed to create conversation: ${error?.message}`)

  const conversationId = data as string
  const created        = typeof data === 'string' // rpc always succeeds or throws

  await audit({
    action:     'dm.conversation_created',
    actorType:  'user',
    actorId:    userId,
    targetType: 'conversation',
    targetId:   conversationId,
    after:      { otherUserId },
  })

  return { conversationId, created }
}

// ── listInbox ─────────────────────────────────────────────────────────────────

export async function listInbox(
  userId: string,
  limit   = 30,
): Promise<Conversation[]> {
  // Join conversations through participants, get the other participant's profile
  const { data, error } = await supabase
    .from('conversation_participants')
    .select(`
      conversation_id,
      last_read_at,
      is_muted,
      conversations:conversation_id (
        id, created_at, updated_at, last_message_at, last_message_preview
      )
    `)
    .eq('user_id', userId)
    .order('conversation_id', { ascending: false })
    .limit(limit)

  if (error) throw new Error(error.message)

  const rows = (data ?? []) as Record<string, unknown>[]

  const result: Conversation[] = []

  for (const row of rows) {
    const conv = row.conversations as Record<string, unknown>
    if (!conv) continue

    const convId = conv.id as string

    // Get other participant
    const { data: others } = await supabase
      .from('conversation_participants')
      .select(`
        user_id,
        profiles:user_id ( username, display_name, avatar_url, is_verified )
      `)
      .eq('conversation_id', convId)
      .neq('user_id', userId)
      .limit(1)
      .single()

    if (!others) continue

    const other = others as Record<string, unknown>
    const profile = other.profiles as Record<string, unknown>

    // Count unread messages
    const { count: unread } = await supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('conversation_id', convId)
      .neq('sender_id', userId)
      .eq('is_deleted', false)
      .gt('created_at', row.last_read_at ?? '1970-01-01')

    result.push({
      id:                 convId,
      createdAt:          conv.created_at  as string,
      updatedAt:          conv.updated_at  as string,
      lastMessageAt:      (conv.last_message_at  as string) ?? null,
      lastMessagePreview: (conv.last_message_preview as string) ?? null,
      otherParticipant: {
        id:          other.user_id as string,
        username:    (profile?.username     as string) ?? '',
        displayName: (profile?.display_name as string) ?? '',
        avatarUrl:   (profile?.avatar_url   as string) ?? null,
        isVerified:  (profile?.is_verified  as boolean) ?? false,
      },
      unreadCount: unread ?? 0,
      isMuted:     row.is_muted as boolean,
    })
  }

  // Sort by last_message_at descending
  return result.sort((a, b) => {
    const ta = a.lastMessageAt ?? a.createdAt
    const tb = b.lastMessageAt ?? b.createdAt
    return tb.localeCompare(ta)
  })
}

// ── assertParticipant ─────────────────────────────────────────────────────────

async function assertParticipant(conversationId: string, userId: string): Promise<void> {
  const { data } = await supabase
    .from('conversation_participants')
    .select('user_id')
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .single()

  if (!data) clientError('Conversation not found or access denied', 404)
}

// ── listMessages ──────────────────────────────────────────────────────────────

export async function listMessages(params: {
  conversationId: string
  userId:         string
  limit?:         number
  before?:        string
}): Promise<{ items: Message[]; nextCursor: string | null }> {
  const { conversationId, userId, limit = 50, before } = params

  await assertParticipant(conversationId, userId)

  let q = supabase
    .from('messages')
    .select(`
      id, conversation_id, sender_id, content_type, body, media_asset_id, is_deleted, created_at,
      media_assets:media_asset_id ( hls_master, thumbnail_url ),
      message_status!message_status_message_id_fkey ( delivered_at, read_at )
    `)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (before) q = q.lt('created_at', before)

  const { data, error } = await q
  if (error) throw new Error(error.message)

  const rows    = (data ?? []) as Record<string, unknown>[]
  const hasMore = rows.length > limit
  const page    = rows.slice(0, limit)

  const items = page.map(r => {
    const asset  = r.media_assets as Record<string, unknown> | null
    const status = (r.message_status as Record<string, unknown>[] | null)?.[0] ?? null

    return {
      id:             r.id             as string,
      conversationId: r.conversation_id as string,
      senderId:       r.sender_id      as string,
      contentType:    r.content_type   as MessageContentType,
      body:           r.is_deleted ? null : (r.body as string | null),
      mediaAssetId:   r.media_asset_id as string | null,
      mediaUrl:       r.is_deleted ? null : ((asset?.hls_master ?? asset?.thumbnail_url) as string | null),
      isDeleted:      r.is_deleted     as boolean,
      createdAt:      r.created_at     as string,
      status:         status ? {
        deliveredAt: (status.delivered_at as string) ?? null,
        readAt:      (status.read_at      as string) ?? null,
      } : null,
    } satisfies Message
  })

  // Mark messages as delivered for the reader
  const undelivered = items
    .filter(m => m.senderId !== userId && !m.isDeleted && m.status?.deliveredAt == null)
    .map(m => m.id)

  if (undelivered.length > 0) {
    const now = new Date().toISOString()
    await supabase.from('message_status').upsert(
      undelivered.map(id => ({ message_id: id, recipient_id: userId, delivered_at: now })),
      { onConflict: 'message_id,recipient_id' },
    )
  }

  return {
    items,
    nextCursor: hasMore && items.length > 0 ? items[items.length - 1]!.createdAt : null,
  }
}

// ── sendMessage ───────────────────────────────────────────────────────────────

export async function sendMessage(params: {
  conversationId: string
  senderId:       string
  contentType:    MessageContentType
  body?:          string
  mediaAssetId?:  string
}): Promise<Message> {
  const { conversationId, senderId, contentType, body, mediaAssetId } = params

  if (contentType === 'text' && !body?.trim()) {
    clientError('Text messages must have a body')
  }
  if (contentType !== 'text' && !mediaAssetId) {
    clientError(`${contentType} messages require a mediaAssetId`)
  }

  await assertParticipant(conversationId, senderId)

  // Verify the media asset belongs to the sender if provided
  if (mediaAssetId) {
    const { data: asset } = await supabase
      .from('media_assets')
      .select('id, status, user_id')
      .eq('id', mediaAssetId)
      .single()

    if (!asset) clientError('Media asset not found', 404)
    const a = asset as Record<string, unknown>
    if (a.user_id !== senderId) clientError('Asset does not belong to you', 403)
    if (a.status !== 'ready')   clientError('Media is not ready yet — wait for processing to complete', 422)
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id:       senderId,
      content_type:    contentType,
      body:            body?.trim() ?? null,
      media_asset_id:  mediaAssetId ?? null,
    })
    .select('id, conversation_id, sender_id, content_type, body, media_asset_id, is_deleted, created_at')
    .single()

  if (error || !data) throw new Error(`Failed to send message: ${error?.message}`)

  const row = data as Record<string, unknown>

  await audit({
    action:     'dm.message_sent',
    actorType:  'user',
    actorId:    senderId,
    targetType: 'conversation',
    targetId:   conversationId,
    after:      { contentType },
  })

  // Fire-and-forget: notify recipient
  ;(async () => {
    try {
      const { data: participant } = await supabase
        .from('conversation_participants')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .neq('user_id', senderId)
        .single()
      const recipientId = (participant as Record<string, unknown> | null)?.user_id as string | undefined
      if (recipientId) {
        await enqueueForUser({ userId: recipientId, type: 'new_message', data: { actor: senderId, conversationId } })
      }
    } catch (_) {}
  })()

  return {
    id:             row.id             as string,
    conversationId: row.conversation_id as string,
    senderId:       row.sender_id      as string,
    contentType:    row.content_type   as MessageContentType,
    body:           row.body           as string | null,
    mediaAssetId:   row.media_asset_id as string | null,
    mediaUrl:       null,
    isDeleted:      row.is_deleted     as boolean,
    createdAt:      row.created_at     as string,
    status:         null,
  }
}

// ── deleteMessage ─────────────────────────────────────────────────────────────
// Soft-delete: replaces body/media with tombstone. Only the sender may delete.

export async function deleteMessage(params: {
  messageId: string
  senderId:  string
}): Promise<void> {
  const { messageId, senderId } = params

  const { data: msg } = await supabase
    .from('messages')
    .select('id, sender_id, is_deleted')
    .eq('id', messageId)
    .single()

  if (!msg) clientError('Message not found', 404)
  const m = msg as Record<string, unknown>
  if (m.sender_id !== senderId) clientError('Only the sender can delete a message', 403)
  if (m.is_deleted)             clientError('Message already deleted', 409)

  await supabase
    .from('messages')
    .update({ is_deleted: true, body: null, media_asset_id: null })
    .eq('id', messageId)

  await audit({
    action:     'dm.message_deleted',
    actorType:  'user',
    actorId:    senderId,
    targetType: 'message',
    targetId:   messageId,
  })
}

// ── markRead ──────────────────────────────────────────────────────────────────

export async function markRead(conversationId: string, userId: string): Promise<void> {
  await assertParticipant(conversationId, userId)

  const now = new Date().toISOString()

  // Update last_read_at on the participant row
  await supabase
    .from('conversation_participants')
    .update({ last_read_at: now })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)

  // Mark all received messages in this conversation as read
  const { data: unread } = await supabase
    .from('messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .neq('sender_id', userId)
    .eq('is_deleted', false)

  if (!unread || unread.length === 0) return

  const ids = (unread as Record<string, unknown>[]).map(r => r.id as string)

  await supabase.from('message_status').upsert(
    ids.map(id => ({ message_id: id, recipient_id: userId, delivered_at: now, read_at: now })),
    { onConflict: 'message_id,recipient_id' },
  )
}

// ── muteConversation ──────────────────────────────────────────────────────────

export async function muteConversation(
  conversationId: string,
  userId:         string,
  mute:           boolean,
): Promise<void> {
  await assertParticipant(conversationId, userId)

  await supabase
    .from('conversation_participants')
    .update({ is_muted: mute })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
}
