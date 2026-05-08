import { supabase }      from '../lib/supabase'
import { audit }         from '../lib/audit.service'
import { moderateText }  from '../lib/perspective'

export interface ChatMessage {
  id:       string
  userId:   string
  message:  string
  sentAt:   string
  profile:  unknown
}

// ── sendMessage ───────────────────────────────────────────────────────────────

export async function sendMessage(params: {
  sessionId: string
  userId:    string
  message:   string
}): Promise<ChatMessage> {
  const { sessionId, userId, message } = params

  // Verify the session is live before accepting messages
  const { data: session } = await supabase
    .from('live_sessions')
    .select('status')
    .eq('id', sessionId)
    .single()

  if (!session) {
    throw Object.assign(new Error('Session not found'), { status: 404 })
  }
  if ((session as Record<string, unknown>).status !== 'live') {
    throw Object.assign(new Error('Chat is only available during a live session'), { status: 422 })
  }

  const moderation = await moderateText(message)
  if (moderation.verdict === 'rejected') {
    throw Object.assign(new Error('Message rejected by content moderation'), { status: 422, code: 'MESSAGE_REJECTED' })
  }

  const { data, error } = await supabase
    .from('live_chat_messages')
    .insert({ session_id: sessionId, user_id: userId, message })
    .select(`
      id, user_id, message, sent_at,
      profiles:user_id ( display_name, username, avatar_url )
    `)
    .single()

  if (error || !data) throw new Error(`Failed to send message: ${error?.message}`)

  const r = data as Record<string, unknown>
  return {
    id:      r.id      as string,
    userId:  r.user_id as string,
    message: r.message as string,
    sentAt:  r.sent_at as string,
    profile: r.profiles,
  }
}

// ── getMessages ───────────────────────────────────────────────────────────────

export async function getMessages(params: {
  sessionId: string
  limit?:    number
  before?:   string
}): Promise<ChatMessage[]> {
  const { sessionId, limit = 50, before } = params

  let q = supabase
    .from('live_chat_messages')
    .select(`
      id, user_id, message, sent_at,
      profiles:user_id ( display_name, username, avatar_url )
    `)
    .eq('session_id', sessionId)
    .eq('is_hidden', false)
    .order('sent_at', { ascending: false })
    .limit(limit)

  if (before) q = q.lt('sent_at', before)

  const { data, error } = await q
  if (error) throw new Error(error.message)

  return (data ?? []).map(r => {
    const row = r as Record<string, unknown>
    return {
      id:      row.id      as string,
      userId:  row.user_id as string,
      message: row.message as string,
      sentAt:  row.sent_at as string,
      profile: row.profiles,
    }
  })
}

// ── hideMessage ───────────────────────────────────────────────────────────────
// Can be called by the session creator or an admin.
// Caller authorization is enforced at the route layer.

export async function hideMessage(params: {
  msgId:       string
  sessionId:   string
  hiddenBy:    string
}): Promise<void> {
  const { msgId, sessionId, hiddenBy } = params

  const { data: msg } = await supabase
    .from('live_chat_messages')
    .select('id, is_hidden')
    .eq('id', msgId)
    .eq('session_id', sessionId)
    .single()

  if (!msg) throw Object.assign(new Error('Message not found'), { status: 404 })
  if ((msg as Record<string, unknown>).is_hidden) {
    throw Object.assign(new Error('Message is already hidden'), { status: 409 })
  }

  await supabase
    .from('live_chat_messages')
    .update({ is_hidden: true, hidden_by: hiddenBy, hidden_at: new Date().toISOString() })
    .eq('id', msgId)

  await audit({
    action:     'stream.chat_hidden',
    actorType:  'user',
    actorId:    hiddenBy,
    targetType: 'chat_message',
    targetId:   msgId,
    after:      { sessionId, hiddenBy },
  })
}
