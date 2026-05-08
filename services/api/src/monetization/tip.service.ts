import { supabase }          from '../lib/supabase'
import { audit }             from '../lib/audit.service'
import { getPlatformConfig } from '../lib/config'

export interface Tip {
  id:                  string
  senderId:            string
  creatorId:           string
  amountCredits:       number
  platformCutCredits:  number
  creatorCutCredits:   number
  message:             string | null
  postId:              string | null
  sessionId:           string | null
  sentAt:              string
}

function mapRow(r: Record<string, unknown>): Tip {
  return {
    id:                 r.id                   as string,
    senderId:           r.sender_id            as string,
    creatorId:          r.creator_id           as string,
    amountCredits:      r.amount_credits       as number,
    platformCutCredits: r.platform_cut_credits as number,
    creatorCutCredits:  r.creator_cut_credits  as number,
    message:            (r.message             as string) ?? null,
    postId:             (r.post_id             as string) ?? null,
    sessionId:          (r.session_id          as string) ?? null,
    sentAt:             r.sent_at              as string,
  }
}

export async function sendTip(params: {
  senderId:      string
  creatorId:     string
  amountCredits: number
  message?:      string
  postId?:       string
  sessionId?:    string
}): Promise<Tip> {
  const { senderId, creatorId, amountCredits, message, postId, sessionId } = params

  // Verify creator exists
  const { data: creator } = await supabase
    .from('users')
    .select('id, is_active')
    .eq('id', creatorId)
    .eq('role', 'creator')
    .single()

  if (!creator) throw Object.assign(new Error('Creator not found'), { status: 404 })
  if (!(creator as Record<string, unknown>).is_active) {
    throw Object.assign(new Error('Creator account is inactive'), { status: 422, code: 'CREATOR_INACTIVE' })
  }

  const feePct = await getPlatformConfig('platform.tip_fee_pct')

  const { data, error } = await supabase.rpc('send_tip_atomic', {
    p_sender_id:        senderId,
    p_creator_id:       creatorId,
    p_amount_credits:   amountCredits,
    p_platform_fee_pct: feePct,
    p_message:          message   ?? null,
    p_post_id:          postId    ?? null,
    p_session_id:       sessionId ?? null,
  })

  if (error) throw Object.assign(new Error(error.message), { status: 500 })

  const result = data as Record<string, unknown>

  switch (result.status) {
    case 'SELF_TIP':
      throw Object.assign(new Error('Cannot tip yourself'), { status: 422, code: 'SELF_TIP' })
    case 'INVALID_AMOUNT':
      throw Object.assign(new Error('Amount must be positive'), { status: 422, code: 'INVALID_AMOUNT' })
    case 'INSUFFICIENT_BALANCE':
      throw Object.assign(new Error('Insufficient credits'), { status: 422, code: 'INSUFFICIENT_BALANCE' })
  }

  await audit({
    action:     'tip.sent',
    actorType:  'user',
    actorId:    senderId,
    targetType: 'user',
    targetId:   creatorId,
    after: {
      tipId:        result.tipId,
      amountCredits,
      creatorCut:   result.creatorCut,
      platformCut:  result.platformCut,
      postId:       postId   ?? null,
      sessionId:    sessionId ?? null,
    },
  })

  // Fetch full tip record
  const { data: tip } = await supabase
    .from('tips')
    .select('*')
    .eq('id', result.tipId as string)
    .single()

  if (!tip) throw Object.assign(new Error('Tip record missing'), { status: 500 })
  return mapRow(tip as Record<string, unknown>)
}
