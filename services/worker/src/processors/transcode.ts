import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

if (ffmpegStatic) ffmpeg.setFfmpegPath(ffmpegStatic)

export interface TranscodeResult {
  masterPlaylist: string   // local path
  hlsDir:         string   // local dir containing all .m3u8 + .ts files
  variants:       Array<{ resolution: string; bandwidth: number; playlist: string }>
}

// Generates adaptive HLS with 360p, 720p (and 1080p when source height ≥ 1080)
export async function transcodeToHls(
  inputPath: string,
  outputDir: string,
  sourceHeight: number,
): Promise<TranscodeResult> {
  mkdirSync(outputDir, { recursive: true })

  const variants: Array<{ resolution: string; bandwidth: number; playlist: string }> = []

  const renditions = [
    { label: '360p',  height: 360,  vbr: '800k',  abr: '96k'  },
    { label: '720p',  height: 720,  vbr: '2500k', abr: '128k' },
    ...(sourceHeight >= 1080 ? [{ label: '1080p', height: 1080, vbr: '5000k', abr: '192k' }] : []),
  ].filter(r => r.height <= sourceHeight + 60)  // don't upscale more than 60px

  await Promise.all(renditions.map(r => transcodeVariant(inputPath, outputDir, r)))

  // Build master playlist
  const masterLines = ['#EXTM3U', '#EXT-X-VERSION:3', '']
  for (const r of renditions) {
    const bw = parseInt(r.vbr) * 1000
    masterLines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bw},RESOLUTION=${Math.round(bw / 14)}x${r.height}`)
    masterLines.push(`${r.label}/playlist.m3u8`)
    variants.push({ resolution: r.label, bandwidth: bw, playlist: `${r.label}/playlist.m3u8` })
  }

  const masterPath = join(outputDir, 'master.m3u8')
  await import('node:fs/promises').then(fs => fs.writeFile(masterPath, masterLines.join('\n')))

  return { masterPlaylist: masterPath, hlsDir: outputDir, variants }
}

async function transcodeVariant(
  inputPath: string,
  outputDir: string,
  rendition: { label: string; height: number; vbr: string; abr: string },
): Promise<void> {
  const variantDir = join(outputDir, rendition.label)
  mkdirSync(variantDir, { recursive: true })

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .size(`?x${rendition.height}`)         // scale to height, preserve aspect ratio
      .videoBitrate(rendition.vbr)
      .audioBitrate(rendition.abr)
      .outputOptions([
        '-hls_time 6',
        '-hls_list_size 0',
        `-hls_segment_filename ${join(variantDir, 'seg%03d.ts')}`,
        '-f hls',
        '-preset fast',
        '-movflags +faststart',
      ])
      .output(join(variantDir, 'playlist.m3u8'))
      .on('end',   () => resolve())
      .on('error', (err: Error) => reject(err))
      .run()
  })
}
