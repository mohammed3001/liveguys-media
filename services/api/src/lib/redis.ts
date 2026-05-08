import Redis from 'ioredis'

const url = process.env.REDIS_URL ?? 'redis://localhost:6379'

export const redis = new Redis(url, {
  maxRetriesPerRequest: 3,
  enableReadyCheck:     true,
  lazyConnect:          false,
})

redis.on('error', (err) => {
  // Log but don't crash — cache misses are acceptable
  console.error('[redis] connection error', err.message)
})
