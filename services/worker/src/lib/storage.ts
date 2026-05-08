import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { createWriteStream, createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

export const s3 = new S3Client({
  region:   process.env.R2_REGION    ?? 'auto',
  endpoint: process.env.R2_ENDPOINT  ?? 'http://localhost:9000',
  credentials: {
    accessKeyId:     process.env.R2_ACCESS_KEY_ID     ?? 'minioadmin',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? 'minioadmin',
  },
  forcePathStyle: true,
})

export const bucket = process.env.R2_BUCKET ?? 'liveguys-media'

export async function downloadToFile(key: string, localPath: string) {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!res.Body) throw new Error(`Empty body for key: ${key}`)
  await pipeline(res.Body as Readable, createWriteStream(localPath))
}

export async function uploadFile(localPath: string, key: string, contentType: string) {
  const body = createReadStream(localPath)
  await s3.send(new PutObjectCommand({
    Bucket:      bucket,
    Key:         key,
    Body:        body,
    ContentType: contentType,
  }))
}

export async function uploadBuffer(buffer: Buffer, key: string, contentType: string) {
  await s3.send(new PutObjectCommand({
    Bucket:      bucket,
    Key:         key,
    Body:        buffer,
    ContentType: contentType,
  }))
}

export function cdnUrl(key: string): string {
  const base = process.env.R2_PUBLIC_URL ?? `http://localhost:9000/${bucket}`
  return `${base}/${key}`
}

export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}
