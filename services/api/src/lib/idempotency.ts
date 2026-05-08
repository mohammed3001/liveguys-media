import { supabase } from './supabase'
import type { Context } from 'hono'

export interface IdempotencyHit {
  cached: true
  code: number
  body: unknown
}

export interface IdempotencyMiss {
  cached: false
  key: string
  userId: string
}

// Reads the Idempotency-Key header and checks the DB cache.
// Returns a hit (replay the stored response) or a miss (proceed + store result).
export async function checkIdempotency(
  c: Context,
  endpoint: string
): Promise<IdempotencyHit | IdempotencyMiss | null> {
  const key    = c.req.header('Idempotency-Key')
  const userId = c.get('userId') as string | undefined

  if (!key || !userId) return null

  const { data: existing } = await supabase
    .from('idempotency_keys')
    .select('response_code, response_body, expires_at')
    .eq('key', key)
    .eq('user_id', userId)
    .gt('expires_at', new Date().toISOString())
    .single()

  if (existing?.response_body) {
    return { cached: true, code: existing.response_code ?? 200, body: existing.response_body }
  }

  return { cached: false, key, userId }
}

// Stores the response for a given idempotency key.
export async function storeIdempotencyResult(
  key: string,
  userId: string,
  endpoint: string,
  code: number,
  body: unknown
): Promise<void> {
  await supabase.from('idempotency_keys').upsert(
    { key, user_id: userId, endpoint, response_code: code, response_body: body },
    { onConflict: 'key,user_id' }
  )
}

// Middleware factory: wraps a route with idempotency check + store.
// Usage: router.post('/initiate', idempotent('payments/initiate'), handler)
export function idempotent(endpoint: string) {
  return async (c: Context, next: () => Promise<void>) => {
    const result = await checkIdempotency(c, endpoint)

    if (result?.cached) {
      return c.json(result.body as Record<string, unknown>, result.code as 200)
    }

    await next()

    // After handler runs, store the response if we have an idempotency key
    if (result && !result.cached) {
      const resBody = await c.res.clone().json().catch(() => null)
      if (resBody) {
        await storeIdempotencyResult(
          result.key,
          result.userId,
          endpoint,
          c.res.status,
          resBody
        )
      }
    }
  }
}
