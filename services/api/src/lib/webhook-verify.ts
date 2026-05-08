import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Constant-time HMAC-SHA256 comparison.
 * Strips a leading "sha256=" prefix from the signature if present (GitHub-style).
 */
export function verifyHmacSha256(rawBody: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false

  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
  const incoming = signature.toLowerCase().replace(/^sha256=/, '')

  try {
    return timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(incoming.padEnd(expected.length, '0'), 'hex'),
    ) && expected.length === incoming.length
  } catch {
    return false
  }
}

/**
 * Asserts a valid HMAC-SHA256 signature. Throws with an HTTP status on failure.
 *   status 500 — secret not configured (misconfiguration, not a caller error)
 *   status 401 — signature present but invalid
 */
export function assertHmacSha256(
  rawBody:     string,
  signature:   string,
  secret:      string | undefined,
  gatewayName: string,
): void {
  if (!secret) {
    throw Object.assign(
      new Error(`${gatewayName} webhook secret not configured`),
      { status: 500 },
    )
  }
  if (!verifyHmacSha256(rawBody, signature, secret)) {
    throw Object.assign(
      new Error(`Invalid ${gatewayName} webhook signature`),
      { status: 401 },
    )
  }
}

/**
 * In production the stub gateways must be fully implemented before receiving live webhooks.
 * In non-production environments we warn and allow through (developer convenience).
 */
export function assertStubNotInProduction(gatewayCode: string): void {
  if (process.env.APP_ENV === 'production') {
    throw Object.assign(
      new Error(`${gatewayCode}: stub adapter must be replaced with a real implementation before going live`),
      { status: 500 },
    )
  }
}
