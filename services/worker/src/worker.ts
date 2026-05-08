import { tmpdir }                from 'node:os'
import { join }                 from 'node:path'
import { mkdirSync, rmSync }    from 'node:fs'
import { readdirSync }          from 'node:fs'

import { supabase }             from './lib/supabase'
import { log }                  from './lib/logger'
import { metrics }              from './lib/metrics'
import { downloadToFile, uploadFile, cdnUrl } from './lib/storage'
import { probeFile }            from './processors/probe'
import { transcodeToHls }       from './processors/transcode'
import { extractThumbnail }     from './processors/thumbnail'
import { processImage }         from './processors/image'
import { moderateAsset }        from './processors/moderation'

const SKIP_FFMPEG   = process.env.SKIP_FFMPEG === 'true'
const MAX_VIDEO_SEC = Number(process.env.MAX_VIDEO_DURATION_SEC ?? 300)  // 5 min

export async function processJob(jobId: string, assetId: string): Promise<number> {
  const startedAt = metrics.start()
  log.info({ jobId, assetId }, 'job started')

  await supabase
    .from('media_assets')
    .update({ status: 'processing', updated_at: new Date().toISOString() })
    .eq('id', assetId)

  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, original_key, mime_type, user_id')
    .eq('id', assetId)
    .single()

  if (!asset?.original_key) throw new Error('Asset has no original_key')

  const workDir = join(tmpdir(), `liveguys_${assetId}`)
  mkdirSync(workDir, { recursive: true })

  try {
    const isVideo   = asset.mime_type?.startsWith('video/') ?? false
    const ext       = asset.original_key.split('.').pop() ?? 'mp4'
    const origLocal = join(workDir, `original.${ext}`)
    const hlsBase   = `media/${asset.user_id}/${assetId}`

    // ── 1. Download ────────────────────────────────────────────────────────────
    await downloadToFile(asset.original_key, origLocal)
    log.debug({ jobId, key: asset.original_key }, 'downloaded original')

    let hlsMaster:  string | null = null
    let thumbUrl:   string | null = null
    let durationSec = 0
    let width = 0, height = 0
    let optimizedKey: string | null = null

    if (isVideo && !SKIP_FFMPEG) {
      // ── 2. Probe ─────────────────────────────────────────────────────────────
      const probe = await probeFile(origLocal)
      durationSec = probe.durationSec
      width       = probe.width
      height      = probe.height
      log.debug({ jobId, width, height, durationSec }, 'probe complete')

      // Enforce max duration
      if (durationSec > MAX_VIDEO_SEC) {
        throw Object.assign(
          new Error(`Video duration ${durationSec}s exceeds limit of ${MAX_VIDEO_SEC}s`),
          { status: 422 },
        )
      }

      // ── 3. Thumbnail ──────────────────────────────────────────────────────────
      const thumbLocal = await extractThumbnail(origLocal, workDir)
      const thumbKey   = `${hlsBase}/thumb.jpg`
      await uploadFile(thumbLocal, thumbKey, 'image/jpeg')
      thumbUrl = cdnUrl(thumbKey)
      log.debug({ jobId, thumbKey }, 'thumbnail uploaded')

      // ── 4. Transcode ──────────────────────────────────────────────────────────
      const hlsDir               = join(workDir, 'hls')
      const { hlsDir: outDir, variants } = await transcodeToHls(origLocal, hlsDir, height)
      log.debug({ jobId, variantCount: variants.length }, 'transcode complete')

      // ── 5. Upload HLS ─────────────────────────────────────────────────────────
      await uploadHlsDirectory(outDir, hlsBase)
      hlsMaster = cdnUrl(`${hlsBase}/master.m3u8`)
      log.debug({ jobId, hlsMaster }, 'hls uploaded')

    } else if (isVideo && SKIP_FFMPEG) {
      hlsMaster   = cdnUrl(asset.original_key)
      log.info({ jobId }, 'SKIP_FFMPEG — using original as stream URL')

    } else {
      // ── Image processing (compression + thumbnail) ──────────────────────────
      const imgResult  = await processImage(origLocal, workDir)
      const optKey     = `${hlsBase}/optimized.webp`
      const optThumbKey = `${hlsBase}/thumb.webp`

      await Promise.all([
        uploadFile(imgResult.optimizedPath, optKey,     'image/webp'),
        uploadFile(imgResult.thumbPath,     optThumbKey, 'image/webp'),
      ])

      thumbUrl     = cdnUrl(optThumbKey)
      optimizedKey = optKey
      width        = imgResult.width
      height       = imgResult.height
      log.debug({ jobId, optKey, width, height }, 'image processed')
    }

    // ── 6. Moderation ─────────────────────────────────────────────────────────
    const { status: moderationStatus, flags } = await moderateAsset(origLocal)
    log.debug({ jobId, moderationStatus }, 'moderation complete')

    // ── 7. Update asset ───────────────────────────────────────────────────────
    await supabase
      .from('media_assets')
      .update({
        status:            'ready',
        hls_master:        hlsMaster ?? (optimizedKey ? cdnUrl(optimizedKey) : null),
        thumbnail_url:     thumbUrl,
        duration_sec:      durationSec || null,
        width:             width  || null,
        height:            height || null,
        moderation_status: moderationStatus,
        moderation_flags:  flags,
        processed_at:      new Date().toISOString(),
        updated_at:        new Date().toISOString(),
      })
      .eq('id', assetId)

    // ── 8. Propagate to linked post ───────────────────────────────────────────
    await supabase
      .from('posts')
      .update({
        hls_url:           hlsMaster,
        thumbnail_url:     thumbUrl,
        moderation_status: moderationStatus === 'approved' ? 'approved' : 'pending',
      })
      .eq('media_asset_id', assetId)

    const durationMs = metrics.succeed(startedAt)
    log.info({ jobId, assetId, durationMs, moderationStatus }, 'job completed')
    return durationMs

  } finally {
    try { rmSync(workDir, { recursive: true, force: true }) } catch {}
  }
}

async function uploadHlsDirectory(localDir: string, s3Prefix: string) {
  const entries = readdirSync(localDir, { withFileTypes: true, recursive: true })
  const uploads: Promise<void>[] = []

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const fullPath = join(entry.parentPath ?? localDir, entry.name)
    const relPath  = fullPath.replace(localDir + '/', '').replace(/\\/g, '/')
    const key      = `${s3Prefix}/${relPath}`
    const ct       = entry.name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl'
                   : entry.name.endsWith('.ts')   ? 'video/mp2t'
                   : 'application/octet-stream'

    uploads.push(uploadFile(fullPath, key, ct))
  }

  await Promise.all(uploads)
}
