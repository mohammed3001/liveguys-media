import sharp from 'sharp'
import { join } from 'node:path'
import { stat } from 'node:fs/promises'

export interface ImageResult {
  optimizedPath: string   // WebP, max 2048×2048
  thumbPath:     string   // WebP, 400×400 cover crop
  width:         number
  height:        number
  fileSizeBytes: number
}

/**
 * Compresses an image and generates a thumbnail.
 * Input: any format supported by libvips (JPEG, PNG, WebP, GIF, TIFF…)
 * Output: two WebP files in outputDir.
 */
export async function processImage(inputPath: string, outputDir: string): Promise<ImageResult> {
  const meta = await sharp(inputPath).metadata()
  const width  = meta.width  ?? 0
  const height = meta.height ?? 0

  const optimizedPath = join(outputDir, 'optimized.webp')
  await sharp(inputPath)
    .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toFile(optimizedPath)

  const thumbPath = join(outputDir, 'thumb.webp')
  await sharp(inputPath)
    .resize(400, 400, { fit: 'cover' })
    .webp({ quality: 80 })
    .toFile(thumbPath)

  const { size: fileSizeBytes } = await stat(optimizedPath)

  return { optimizedPath, thumbPath, width, height, fileSizeBytes }
}
