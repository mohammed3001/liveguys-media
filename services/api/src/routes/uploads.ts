import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }     from '../middleware/auth'
import { requireEligibility } from '../middleware/guards'
import { rateLimit }          from '../lib/rate-limit'
import { initUpload, completeUpload, getAssetStatus } from '../media/upload.service'
import {
  initMultipart,
  getPartPresignUrl,
  completeMultipart,
  abortMultipart,
} from '../media/multipart.service'

export const uploadsRouter = new Hono()
uploadsRouter.use('*', authMiddleware)

// Upload rate limit: 20 requests/min per user covers init + status polling
const uploadRateLimit = rateLimit({ limit: 20, windowMs: 60_000, keyPrefix: 'rl:upload' })

// ── Single presigned-URL upload ────────────────────────────────────────────

const initSchema = z.object({
  contentType:   z.string().min(1),
  fileSizeBytes: z.number().int().positive(),
  filename:      z.string().min(1),
})

uploadsRouter.post('/init', uploadRateLimit, requireEligibility('upload_media'), zValidator('json', initSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')
  const result = await initUpload({ userId, ...body })
  return c.json({ data: result }, 201)
})

uploadsRouter.post('/complete', zValidator('json', z.object({ uploadId: z.string().uuid() })), async (c) => {
  const userId      = c.get('userId')
  const { uploadId } = c.req.valid('json')
  const result = await completeUpload({ userId, uploadId })
  return c.json({ data: result })
})

uploadsRouter.get('/status/:assetId', async (c) => {
  const userId  = c.get('userId')
  const assetId = c.req.param('assetId')
  const asset   = await getAssetStatus(userId, assetId)
  return c.json({ data: asset })
})

// ── Multipart upload ───────────────────────────────────────────────────────
// Use when file > 50 MB or when resumability is needed.
// Flow: init → n × part (get presigned URL, PUT chunk) → complete
//        OR: abort (on user cancel / unrecoverable error)

const multipartInitSchema = z.object({
  contentType:   z.string().min(1),
  fileSizeBytes: z.number().int().positive(),
  filename:      z.string().min(1),
  partCount:     z.number().int().min(1).max(100),
})

// POST /api/uploads/multipart/init
uploadsRouter.post('/multipart/init', uploadRateLimit, requireEligibility('upload_media'), zValidator('json', multipartInitSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')
  const result = await initMultipart({ userId, ...body })
  return c.json({ data: result }, 201)
})

// GET /api/uploads/multipart/part/:uploadId/:partNumber
// Returns a presigned PUT URL valid for 1 hour. Client uploads the chunk directly to S3.
uploadsRouter.get('/multipart/part/:uploadId/:partNumber', async (c) => {
  const userId     = c.get('userId')
  const uploadId   = c.req.param('uploadId')
  const partNumber = Number(c.req.param('partNumber'))

  if (!Number.isInteger(partNumber) || partNumber < 1) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid partNumber' } }, 400)
  }

  const result = await getPartPresignUrl({ userId, uploadId, partNumber })
  return c.json({ data: result })
})

const multipartCompleteSchema = z.object({
  uploadId: z.string().uuid(),
  parts:    z.array(z.object({
    partNumber: z.number().int().min(1),
    etag:       z.string().min(1),
  })).min(1),
})

// POST /api/uploads/multipart/complete
uploadsRouter.post('/multipart/complete', zValidator('json', multipartCompleteSchema), async (c) => {
  const userId = c.get('userId')
  const body   = c.req.valid('json')
  const result = await completeMultipart({ userId, ...body })
  return c.json({ data: result })
})

// DELETE /api/uploads/multipart/abort/:uploadId
uploadsRouter.delete('/multipart/abort/:uploadId', async (c) => {
  const userId   = c.get('userId')
  const uploadId = c.req.param('uploadId')
  const result   = await abortMultipart({ userId, uploadId })
  return c.json({ data: result })
})
