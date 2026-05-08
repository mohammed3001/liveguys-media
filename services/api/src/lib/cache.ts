import { redis } from './redis'

const TTL_S = Number(process.env.FEED_CACHE_TTL_S ?? 30)

export async function getCached<T>(key: string): Promise<T | null> {
  try {
    const raw = await redis.get(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export async function setCached(key: string, data: unknown, ttlS = TTL_S): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(data), 'EX', ttlS)
  } catch {
    // Cache write failure is non-fatal
  }
}

export async function deleteCached(pattern: string): Promise<void> {
  try {
    // SCAN instead of KEYS to avoid blocking Redis on large keyspaces
    const keys: string[] = []
    let cursor = '0'
    do {
      const [nextCursor, found] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100)
      cursor = nextCursor
      keys.push(...found)
    } while (cursor !== '0')

    if (keys.length > 0) await redis.del(...keys)
  } catch {
    // Non-fatal
  }
}

export function feedKey(userId: string | undefined, cursor: string | undefined): string {
  const u = userId ?? 'anon'
  const c = cursor  ?? 'start'
  return `feed:${u}:${c}`
}

export function followingFeedKey(userId: string, cursor: string | undefined): string {
  return `feed:following:${userId}:${cursor ?? 'start'}`
}

export async function invalidateFollowingFeed(userId: string): Promise<void> {
  await deleteCached(`feed:following:${userId}:*`)
}
