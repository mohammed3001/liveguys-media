import { supabase } from '../lib/supabase'
import {
  createMultipartUpload,
  presignMultipartPart,
  completeMultipartUpload,
  abortMultipartUpload,
} from '../lib/storage'
import { audit } from '../lib/audit.service'

const ALLOWED_VIDEO = new Set(['video/mp4', 'video/webm', 'video/mov', 'video/quicktime'])
const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_VIDEO_BYTES = 500 * 1024 * 1024
const MAX_IMAGE_BYTES =  20 * 1024 * 1024
const MAX_PARTS       = 100
const MIN_PART_BYTES  = 5 * 1024 * 1024   // S3 requires ≥5 MB per part (except the last)

function clientError(message: string, status = 422): never {
  throw Object.assign(new Error(message), { status })
}

export async function initMultipart(params: {
  userId:        string
  contentType:   string
  fileSizeBytes: number
  filename:      string
  partCount:     number
}) {
  const { userId, contentType, fileSizeBytes, filename, partCount } = params

  const isVideo = ALLOWED_VIDEO.has(contentType)
  const isImage = ALLOWED_IMAGE.has(contentType)
  if (!isVideo && !isImage) clientError(`Unsupported content type: ${contentType}`)

  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
  if (fileSizeBytes > maxBytes) {
    clientError(`File too large. Max ${maxBytes / 1024 / 1024} MB.`)
  }
  if (partCount < 1 || partCount > MAX_PARTS) {
    clientError(`partCount must be between 1 and ${MAX_PARTS}`)
  }

  const uploadId = crypto.randomUUID()
  const ext      = filename.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? 'bin'
  const key      = `uploads/${userId}/${uploadId}/original.${ext}`

  const s3UploadId = await createMultipartUpload(key, contentType)

  const { data: asset, error } = await supabase
    .from('media_assets')
    .insert({
      upload_id:       uploadId,
      user_id:         userId,
      original_key:    key,
      mime_type:       contentType,
      file_size_bytes: fileSizeBytes,
      status:          'uploading',
      is_multipart:    true,
      s3_upload_id:    s3UploadId,
    })
    .select('id')
    .single()

  if (error || !asset) throw new Error(`Failed to create media_asset: ${error?.message}`)

  await audit({
    action:     'media.multipart_initiated',
    actorType:  'user',
    actorId:    userId,
    targetType: 'media_asset',
    targetId:   asset.id,
    after:      { uploadId, contentType, fileSizeBytes, partCount },
  })

  return { uploadId, assetId: asset.id, partCount, minPartBytes: MIN_PART_BYTES }
}

export async function getPartPresignUrl(params: {
  userId:     string
  uploadId:   string
  partNumber: number
}) {
  const { userId, uploadId, partNumber } = params

  if (partNumber < 1 || partNumber > MAX_PARTS) clientError('Invalid partNumber')

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, s3_upload_id, original_key, user_id, status')
    .eq('upload_id', uploadId)
    .single()

  if (!asset || asset.user_id !== userId)  clientError('Upload not found', 404)
  if (asset.status !== 'uploading')         clientError('Upload already completed or aborted', 409)
  if (!asset.s3_upload_id)                  clientError('Not a multipart upload', 400)

  const url = await presignMultipartPart(asset.original_key, asset.s3_upload_id, partNumber)
  return { url, partNumber }
}

export async function completeMultipart(params: {
  userId:   string
  uploadId: string
  parts:    Array<{ partNumber: number; etag: string }>
}) {
  const { userId, uploadId, parts } = params

  if (!Array.isArray(parts) || parts.length === 0) clientError('parts array is required')

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, s3_upload_id, original_key, user_id, status')
    .eq('upload_id', uploadId)
    .single()

  if (!asset || asset.user_id !== userId)  clientError('Upload not found', 404)
  if (asset.status !== 'uploading')         clientError('Upload already completed or aborted', 409)
  if (!asset.s3_upload_id)                  clientError('Not a multipart upload', 400)

  // Assemble the parts in S3
  await completeMultipartUpload(asset.original_key, asset.s3_upload_id, parts)

  // Mark uploaded and enqueue
  await supabase
    .from('media_assets')
    .update({ status: 'uploaded', updated_at: new Date().toISOString() })
    .eq('id', asset.id)

  await supabase
    .from('media_processing_jobs')
    .insert({ media_asset_id: asset.id, status: 'queued' })

  await audit({
    action:     'media.multipart_completed',
    actorType:  'user',
    actorId:    userId,
    targetType: 'media_asset',
    targetId:   asset.id,
    after:      { uploadId, partCount: parts.length, queued: true },
  })

  return { assetId: asset.id, status: 'uploaded', queued: true }
}

export async function abortMultipart(params: { userId: string; uploadId: string }) {
  const { userId, uploadId } = params

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, s3_upload_id, original_key, user_id, status')
    .eq('upload_id', uploadId)
    .single()

  if (!asset || asset.user_id !== userId) clientError('Upload not found', 404)

  if (asset.s3_upload_id && asset.status === 'uploading') {
    await abortMultipartUpload(asset.original_key, asset.s3_upload_id)
  }

  await supabase
    .from('media_assets')
    .update({ status: 'failed', processing_error: 'Aborted by user', updated_at: new Date().toISOString() })
    .eq('id', asset.id)

  return { aborted: true }
}
