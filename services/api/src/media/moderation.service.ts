import { supabase }      from '../lib/supabase'
import { audit }         from '../lib/audit.service'
import { deleteCached }  from '../lib/cache'

// Phase 5 placeholder — real NSFW/pHash detection runs in the worker.
// This service handles the admin-facing side: queue, approve, reject.

export type ModerationAction = 'approve' | 'reject' | 'manual_review'

export async function getModerationQueue(params: {
  status?: string
  limit?:  number
  offset?: number
}) {
  const { status = 'manual_review', limit = 50, offset = 0 } = params

  const { data, count } = await supabase
    .from('media_assets')
    .select(`
      id, user_id, mime_type, thumbnail_url, original_key,
      moderation_status, moderation_flags, created_at,
      profiles:user_id ( display_name, username )
    `, { count: 'exact' })
    .eq('moderation_status', status)
    .eq('status', 'ready')
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1)

  return { items: data ?? [], total: count ?? 0 }
}

export async function moderateAsset(params: {
  assetId:   string
  action:    ModerationAction
  adminId:   string
  reason?:   string
}) {
  const { assetId, action, adminId, reason } = params

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, moderation_status, user_id')
    .eq('id', assetId)
    .single()

  if (!asset) throw Object.assign(new Error('Asset not found'), { status: 404 })

  const newStatus = action === 'approve' ? 'approved'
                  : action === 'reject'  ? 'rejected'
                  :                        'manual_review'

  await supabase
    .from('media_assets')
    .update({
      moderation_status: newStatus,
      moderation_flags:  reason ? { admin_reason: reason } : {},
      updated_at:        new Date().toISOString(),
    })
    .eq('id', assetId)

  // If rejected, also reject the linked post
  if (action === 'reject') {
    await supabase
      .from('posts')
      .update({ moderation_status: 'rejected' })
      .eq('media_asset_id', assetId)
  }

  // If approved, also approve the linked post (if it was pending)
  if (action === 'approve') {
    await supabase
      .from('posts')
      .update({ moderation_status: 'approved' })
      .eq('media_asset_id', assetId)
      .eq('moderation_status', 'pending')
  }

  const auditAction = action === 'approve'
    ? 'moderation.asset_approved'
    : action === 'reject'
    ? 'moderation.asset_rejected'
    : 'moderation.asset_manual_review'

  await audit({
    action:    auditAction,
    actorType: 'admin',
    actorId:   adminId,
    targetType: 'media_asset',
    targetId:  assetId,
    before:    { moderation_status: asset.moderation_status },
    after:     { moderation_status: newStatus, reason },
  })

  // Approve or reject changes post visibility — clear all feed caches
  if (action === 'approve' || action === 'reject') {
    await Promise.all([
      deleteCached('feed:*'),
      deleteCached('discover:*'),
    ]).catch(() => {})
  }

  return { assetId, moderation_status: newStatus }
}
