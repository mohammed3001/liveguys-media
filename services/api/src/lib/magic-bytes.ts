/**
 * Magic-byte signatures for each allowed MIME type.
 * Each entry is an offset into the file and the expected byte sequence.
 * We read only the first 12 bytes to cover all patterns.
 */

interface Signature {
  offset:  number
  bytes:   number[]
}

const SIGNATURES: Record<string, Signature[]> = {
  'video/mp4':       [{ offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] }],  // ftyp box
  'video/quicktime': [{ offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] }],
  'video/mov':       [{ offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] }],
  'video/webm':      [{ offset: 0, bytes: [0x1A, 0x45, 0xDF, 0xA3] }],
  'video/x-msvideo': [{ offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] }],  // RIFF (AVI)
  'image/jpeg':      [{ offset: 0, bytes: [0xFF, 0xD8, 0xFF] }],
  'image/png':       [{ offset: 0, bytes: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] }],
  'image/webp':      [{ offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] }],  // RIFF...WEBP at offset 8
  'image/gif':       [
    { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },  // GIF87a
    { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },  // GIF89a
  ],
}

/**
 * Returns true if `header` (first ≥12 bytes of the file) matches at least
 * one known signature for the given MIME type.
 */
export function matchesMagicBytes(mimeType: string, header: Buffer): boolean {
  const sigs = SIGNATURES[mimeType]
  if (!sigs) return false

  return sigs.some(sig => {
    if (header.length < sig.offset + sig.bytes.length) return false
    return sig.bytes.every((b, i) => header[sig.offset + i] === b)
  })
}

/**
 * Extra check for WebP: bytes 8–11 must equal 'W','E','B','P'.
 * Called after matchesMagicBytes('image/webp', ...) returns true.
 */
export function isReallyWebp(header: Buffer): boolean {
  if (header.length < 12) return false
  return header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50
}

export function validateMagicBytes(mimeType: string, header: Buffer): void {
  const ok = mimeType === 'image/webp'
    ? matchesMagicBytes(mimeType, header) && isReallyWebp(header)
    : matchesMagicBytes(mimeType, header)

  if (!ok) {
    throw Object.assign(
      new Error(`File content does not match declared MIME type: ${mimeType}`),
      { status: 422 },
    )
  }
}
