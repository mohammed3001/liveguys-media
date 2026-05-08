import ffmpeg from 'fluent-ffmpeg'
import { join } from 'node:path'

// Extracts a single JPEG thumbnail at the given timestamp (default 1s into video)
export async function extractThumbnail(
  inputPath: string,
  outputDir: string,
  timestampSec = 1,
): Promise<string> {
  const filename = 'thumb.jpg'

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .screenshots({
        timestamps: [timestampSec],
        filename,
        folder:     outputDir,
        size:       '640x?',
      })
      .on('end',   () => resolve(join(outputDir, filename)))
      .on('error', reject)
  })
}
