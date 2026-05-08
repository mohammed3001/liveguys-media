import { createMiddleware } from 'hono/factory'
import { supabase } from '../lib/supabase'
import { redis }   from '../lib/redis'

declare module 'hono' {
  interface ContextVariableMap {
    userId:      string
    userRole:    string
    userCountry: string
  }
}

const USER_AUTH_TTL = 60 // seconds

interface CachedUserAuth {
  role:         string
  country_code: string
}

async function getCachedUserAuth(userId: string): Promise<CachedUserAuth | null> {
  try {
    const raw = await redis.get(`user_auth:${userId}`)
    if (!raw) return null
    return JSON.parse(raw) as CachedUserAuth
  } catch {
    return null
  }
}

async function setCachedUserAuth(userId: string, data: CachedUserAuth): Promise<void> {
  try {
    await redis.set(`user_auth:${userId}`, JSON.stringify(data), 'EX', USER_AUTH_TTL)
  } catch {
    // Cache write failure is non-fatal
  }
}

/** Invalidate the auth cache for a user after role, freeze, or ban changes. */
export async function invalidateUserCache(userId: string): Promise<void> {
  try {
    await redis.del(`user_auth:${userId}`)
  } catch {
    // Non-fatal
  }
}

// Extracts and verifies the Supabase JWT from the Authorization header.
// Sets ctx.userId, ctx.userRole, ctx.userCountry for downstream handlers.
// Role and country are cached in Redis for 60 seconds to avoid a DB hit on every request.
export const authMiddleware = createMiddleware(async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header?.startsWith('Bearer ')) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Missing bearer token' } }, 401)
  }

  const token = header.slice(7)
  const { data: { user }, error } = await supabase.auth.getUser(token)

  if (error || !user) {
    return c.json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } }, 401)
  }

  let cached = await getCachedUserAuth(user.id)

  if (!cached) {
    const { data: profile } = await supabase
      .from('users')
      .select('role, country_code')
      .eq('id', user.id)
      .single()

    cached = {
      role:         profile?.role         ?? 'viewer',
      country_code: profile?.country_code ?? 'IQ',
    }

    await setCachedUserAuth(user.id, cached)
  }

  c.set('userId',      user.id)
  c.set('userRole',    cached.role)
  c.set('userCountry', cached.country_code)

  await next()
})
