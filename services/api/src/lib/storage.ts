import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export const s3 = new S3Client({
  region:      process.env.R2_REGION    ?? 'auto',
  endpoint:    process.env.R2_ENDPOINT  ?? 'http://localhost:9000',
  credentials: {
    accessKeyId:     process.env.R2_ACCESS_KEY_ID     ?? 'minioadmin',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? 'minioadmin',
  },
  forcePathStyle: true,  // required for MinIO path-style addressing
})

export const bucket = process.env.R2_BUCKET ?? 'liveguys-media'

export async function presignUpload(key: string, contentType: string, expiresIn = 3600) {
  const cmd = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType })
  return getSignedUrl(s3, cmd, { expiresIn })
}

export async function presignDownload(key: string, expiresIn = 300) {
  const cmd = new GetObjectCommand({ Bucket: bucket, Key: key })
  return getSignedUrl(s3, cmd, { expiresIn })
}

export async function deleteObject(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
}

export function cdnUrl(key: string): string {
  const base = process.env.R2_PUBLIC_URL ?? `http://localhost:9000/${bucket}`
  return `${base}/${key}`
}

// ── Multipart upload helpers ────────────────────────────────────────────────

export async function createMultipartUpload(key: string, contentType: string): Promise<string> {
  const res = await s3.send(new CreateMultipartUploadCommand({
    Bucket:      bucket,
    Key:         key,
    ContentType: contentType,
  }))
  if (!res.UploadId) throw new Error('S3 did not return an UploadId for multipart upload')
  return res.UploadId
}

export async function presignMultipartPart(
  key:        string,
  uploadId:   string,
  partNumber: number,
  expiresIn = 3600,
): Promise<string> {
  const cmd = new UploadPartCommand({
    Bucket:     bucket,
    Key:        key,
    UploadId:   uploadId,
    PartNumber: partNumber,
  })
  return getSignedUrl(s3, cmd, { expiresIn })
}

export async function completeMultipartUpload(
  key:      string,
  uploadId: string,
  parts:    Array<{ partNumber: number; etag: string }>,
): Promise<void> {
  await s3.send(new CompleteMultipartUploadCommand({
    Bucket:            bucket,
    Key:               key,
    UploadId:          uploadId,
    MultipartUpload: {
      Parts: parts.map(p => ({ PartNumber: p.partNumber, ETag: p.etag })),
    },
  }))
}

export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }))
}

// ── Security helpers ────────────────────────────────────────────────────────

/** Checks that an object exists in storage. Returns null if not found. */
export async function headObject(key: string): Promise<{ contentLength: number; contentType: string | undefined } | null> {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return {
      contentLength: res.ContentLength ?? 0,
      contentType:   res.ContentType,
    }
  } catch (err: unknown) {
    if ((err as { name?: string }).name === 'NotFound' || (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
      return null
    }
    throw err
  }
}

/**
 * Reads the first `byteCount` bytes of an object for magic-byte validation.
 * Returns null if the object does not exist.
 */
export async function readFirstBytes(key: string, byteCount = 16): Promise<Buffer | null> {
  try {
    const res = await s3.send(new GetObjectCommand({
      Bucket: bucket,
      Key:    key,
      Range:  `bytes=0-${byteCount - 1}`,
    }))

    const chunks: Uint8Array[] = []
    if (res.Body && typeof (res.Body as { transformToByteArray?: () => Promise<Uint8Array> }).transformToByteArray === 'function') {
      const bytes = await (res.Body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray()
      return Buffer.from(bytes)
    }
    // Node.js stream fallback
    const stream = res.Body as NodeJS.ReadableStream
    await new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(chunk))
      stream.on('end', resolve)
      stream.on('error', reject)
    })
    return Buffer.concat(chunks)
  } catch (err: unknown) {
    if ((err as { name?: string }).name === 'NotFound' || (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
      return null
    }
    throw err
  }
}
