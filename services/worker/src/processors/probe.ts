import ffmpeg from 'fluent-ffmpeg'
import ffprobeInstaller from '@ffprobe-installer/ffprobe'

ffmpeg.setFfprobePath(ffprobeInstaller.path)

export interface ProbeResult {
  durationSec: number
  width:       number
  height:      number
  bitrate:     number
  codec:       string
}

export async function probeFile(localPath: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(localPath, (err, metadata) => {
      if (err) return reject(err)

      const videoStream = metadata.streams.find(s => s.codec_type === 'video')
      const durationSec = Math.round(Number(metadata.format.duration ?? 0))
      const width       = videoStream?.width  ?? 0
      const height      = videoStream?.height ?? 0
      const bitrate     = Math.round(Number(metadata.format.bit_rate ?? 0))
      const codec       = videoStream?.codec_name ?? 'unknown'

      resolve({ durationSec, width, height, bitrate, codec })
    })
  })
}
