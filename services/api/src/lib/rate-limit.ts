import { createMiddleware } from 'hono/factory'
import { redis } from './redis'

export interface RateLimitOpts {
  limit:    number   // max requests
  windowMs: number   // rolling window in ms
  keyPrefix: string  // e.g. 'rl:upload'
}

/**
 * Sliding-window rate limiter backed by Redis sorted sets.
 * Uses the authenticated userId when available, falls back to IP.
 */
export function rateLimit(opts: RateLimitOpts) {
  return createMiddleware(async (c, next) => {
    const userId = (c as { get: (k: string) => string | undefined }).get?.('userId')
    const ip     = c.req.header('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
    const id     = userId ?? ip
    const key    = `${opts.keyPrefix}:${id}`
    const now    = Date.now()
    const cutoff = now - opts.windowMs

    try {
      const pipe = redis.pipeline()
      pipe.zremrangebyscore(key, '-inf', cutoff)
      pipe.zadd(key, now, `${now}-${Math.random().toString(36).slice(2)}`)
      pipe.zcard(key)
      pipe.pexpire(key, opts.windowMs)
      const results = await pipe.exec()

      const count     = (results?.[2]?.[1] as number) ?? 0
      const remaining = Math.max(0, opts.limit - count)

      c.header('X-RateLimit-Limit',     String(opts.limit))
      c.header('X-RateLimit-Remaining', String(remaining))
      c.header('X-RateLimit-Reset',     String(Math.ceil((now + opts.windowMs) / 1000)))

      if (count > opts.limit) {
        return c.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } },
          429,
        )
      }
    } catch {
      // Redis down: let request through rather than block the platform
    }

    return next()
  })
}
