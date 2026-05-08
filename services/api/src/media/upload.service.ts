import { supabase }                        from '../lib/supabase'
import { presignUpload, headObject, readFirstBytes } from '../lib/storage'
import { audit }                           from '../lib/audit.service'
import { validateMagicBytes }              from '../lib/magic-bytes'

const ALLOWED_VIDEO = new Set(['video/mp4', 'video/webm', 'video/mov', 'video/quicktime', 'video/x-msvideo'])
const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_VIDEO_BYTES = 500 * 1024 * 1024   // 500 MB
const MAX_IMAGE_BYTES =  20 * 1024 * 1024   //  20 MB

function clientError(message: string, status = 422): never {
  throw Object.assign(new Error(message), { status })
}

export async function initUpload(params: {
  userId:        string
  contentType:   string
  fileSizeBytes: number
  filename:      string
}) {
  const { userId, contentType, fileSizeBytes, filename } = params

  const isVideo = ALLOWED_VIDEO.has(contentType)
  const isImage = ALLOWED_IMAGE.has(contentType)
  if (!isVideo && !isImage) clientError(`Unsupported content type: ${contentType}`)

  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
  if (fileSizeBytes > maxBytes) {
    clientError(`File too large. Max ${maxBytes / 1024 / 1024} MB for ${isVideo ? 'video' : 'image'}.`)
  }

  const uploadId = crypto.randomUUID()
  const ext      = filename.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? 'bin'
  const key      = `uploads/${userId}/${uploadId}/original.${ext}`

  const { data: asset, error } = await supabase
    .from('media_assets')
    .insert({
      upload_id:       uploadId,
      user_id:         userId,
      original_key:    key,
      mime_type:       contentType,
      file_size_bytes: fileSizeBytes,
      status:          'uploading',
    })
    .select('id')
    .single()

  if (error || !asset) throw new Error(`Failed to create media_asset: ${error?.message}`)

  const uploadUrl = await presignUpload(key, contentType, 3600)

  await audit({
    action:    'media.upload_initiated',
    actorType: 'user',
    actorId:   userId,
    targetType: 'media_asset',
    targetId:  asset.id,
    after:     { uploadId, contentType, fileSizeBytes },
  })

  return { uploadId, assetId: asset.id, uploadUrl, expiresIn: 3600 }
}

export async function completeUpload(params: { userId: string; uploadId: string }) {
  const { userId, uploadId } = params

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, status, user_id, original_key, mime_type')
    .eq('upload_id', uploadId)
    .single()

  if (!asset)                       clientError('Upload session not found', 404)
  if (asset.user_id !== userId)     clientError('Forbidden', 403)
  if (asset.status !== 'uploading') clientError('Upload already completed or in wrong state', 409)

  // Verify the object actually landed in storage (prevents spoofed completes)
  const meta = await headObject(asset.original_key as string)
  if (!meta) clientError('Upload not found in storage — the file was never uploaded', 422)

  // Magic-byte validation: read first 16 bytes and compare against declared MIME type
  const header = await readFirstBytes(asset.original_key as string, 16)
  if (header) {
    validateMagicBytes(asset.mime_type as string, header)
  }

  await supabase
    .from('media_assets')
    .update({ status: 'uploaded', updated_at: new Date().toISOString() })
    .eq('id', asset.id)

  // Enqueue processing
  await supabase
    .from('media_processing_jobs')
    .insert({ media_asset_id: asset.id, status: 'queued' })

  await audit({
    action:    'media.upload_completed',
    actorType: 'user',
    actorId:   userId,
    targetType: 'media_asset',
    targetId:  asset.id,
    after:     { uploadId, status: 'uploaded', queued: true },
  })

  return { assetId: asset.id, status: 'uploaded', queued: true }
}

export async function getAssetStatus(userId: string, assetId: string) {
  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, status, moderation_status, hls_master, thumbnail_url, duration_sec, processing_error')
    .eq('id', assetId)
    .eq('user_id', userId)
    .single()

  if (!asset) clientError('Asset not found', 404)
  return asset
}
