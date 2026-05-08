import { supabase } from './supabase'

export type AuditAction =
  | 'payment.initiated'
  | 'payment.processing'
  | 'payment.completed'
  | 'payment.failed'
  | 'payment.refunded'
  | 'payment.disputed'
  | 'kyc.submitted'
  | 'kyc.processing'
  | 'kyc.approved'
  | 'kyc.rejected'
  | 'kyc.expired'
  | 'kyc.manual_review'
  | 'wallet.credited'
  | 'wallet.debited'
  | 'user.frozen'
  | 'user.unfrozen'
  | 'user.banned'
  | 'profile.verified'
  | 'profile.unverified'
  | 'eligibility.recalculated'
  | 'gateway.routed'
  | 'webhook.received'
  | 'webhook.processed'
  | 'webhook.failed'
  | 'media.upload_initiated'
  | 'media.upload_completed'
  | 'media.multipart_initiated'
  | 'media.multipart_completed'
  | 'media.multipart_aborted'
  | 'moderation.asset_approved'
  | 'moderation.asset_rejected'
  | 'moderation.asset_manual_review'
  | 'post.created'
  | 'social.followed'
  | 'social.unfollowed'
  | 'stream.session_created'
  | 'stream.session_started'
  | 'stream.session_ended'
  | 'stream.gift_sent'
  | 'stream.private_access_granted'
  | 'stream.chat_hidden'
  | 'subscription.created'
  | 'subscription.renewed'
  | 'subscription.renewal_failed'
  | 'subscription.cancelled'
  | 'subscription.expired'
  | 'subscription.reactivated'
  | 'ppv.purchased'
  | 'tip.sent'
  | 'payout.requested'
  | 'payout.approved'
  | 'payout.rejected'
  | 'payout.retried'
  | 'payout.completed'
  | 'payout.failed'
  | 'wallet.locked'
  | 'wallet.unlocked'
  | 'event.created'
  | 'event.updated'
  | 'event.cancelled'
  | 'event.registration.created'
  | 'event.registration.cancelled'
  | 'ad.creative_approved'
  | 'ad.creative_rejected'
  | 'ad.campaign_created'
  | 'ad.campaign_updated'
  | 'notification.broadcast'
  | 'notification.sent'
  | 'user.data_exported'
  | 'user.deletion_requested'
  | 'config.updated'
  | 'crisis_mode.activated'
  | 'crisis_mode.deactivated'
  | 'dmca.submitted'
  | 'dmca.actioned'
  | 'user.mfa_enrolled'
  | 'story.hidden'
  | 'story.approved'
  | 'story.deleted'
  | 'user.mfa_unenrolled'
  | 'dm.conversation_created'
  | 'dm.message_sent'
  | 'dm.message_deleted'
  | 'stream.user_kicked'
  | 'stream.user_muted'
  | 'stream.moderator_assigned'
  | 'post.commented'
  | 'post.hidden'
  | 'post.restored'
  | 'post.deleted'
  | 'post.featured'
  | 'post.unfeatured'
  | 'creator.featured'
  | 'creator.unfeatured'
  | 'comment.deleted'
  | 'comment.restored'
  | 'report.actioned'
  | 'report.dismissed'
  | 'gift.created'
  | 'gift.updated'
  | 'gift.activated'
  | 'gift.deactivated'
  | 'credit_package.created'
  | 'credit_package.updated'
  | 'credit_package.activated'
  | 'credit_package.deactivated'
  | 'credit_package.deleted'

export type AuditActorType = 'admin' | 'system' | 'webhook' | 'user'

export interface AuditParams {
  action: AuditAction
  actorId?: string
  actorType?: AuditActorType
  targetType?: string
  targetId?: string
  before?: unknown
  after?: unknown
}

// Writes a structured audit entry. Never throws — audit failures must not crash the caller.
export async function audit(params: AuditParams): Promise<void> {
  try {
    await supabase.from('admin_audit_logs').insert({
      admin_id:    params.actorId   ?? null,
      actor_type:  params.actorType ?? 'system',
      action:      params.action,
      target_type: params.targetType ?? null,
      target_id:   params.targetId   ?? null,
      before:      params.before     ?? null,
      after:       params.after      ?? null,
    })
  } catch (err) {
    console.error('[audit] write failed — non-fatal:', err)
  }
}
