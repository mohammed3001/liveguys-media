export type ConfigScope = 'global' | 'country' | 'role' | 'gateway'

export interface ConfigEntry {
  key: string
  value: unknown
  scope: ConfigScope
  scopeValue?: string
}

// Keys used across the platform — add here as features grow
export const CONFIG_KEYS = {
  PLATFORM_COMMISSION_PCT: 'platform.commission_pct',
  GIFTS_MIN_THRESHOLD_PRIVATE: 'gifts.min_threshold_private',
  GIFTS_CONVERSION_RATE: 'gifts.conversion_rate_usd',
  FEED_MAX_VIDEO_LENGTH_SEC: 'feed.max_video_length_sec',
  KYC_REQUIRED_FOR_MONETIZATION: 'kyc.required_for_monetization',
  ADULT_CONTENT_ENABLED: 'content.adult_enabled',
  WITHDRAWAL_MIN_USD: 'payouts.min_amount_usd',
  GIFT_SURGE_MULTIPLIER: 'gifts.surge_multiplier',
  GIFT_SURGE_ACTIVE: 'gifts.surge_active',
} as const

export type ConfigKey = (typeof CONFIG_KEYS)[keyof typeof CONFIG_KEYS]

// Lightweight client — actual implementation uses Redis cache with Supabase fallback
export class ConfigClient {
  private cache = new Map<string, { value: unknown; expiresAt: number }>()
  private ttlMs: number

  constructor(ttlMs = 30_000) {
    this.ttlMs = ttlMs
  }

  async get<T>(key: ConfigKey, scope?: ConfigScope, scopeValue?: string): Promise<T | null> {
    const cacheKey = `${key}:${scope ?? 'global'}:${scopeValue ?? ''}`
    const cached = this.cache.get(cacheKey)

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T
    }

    // Caller must inject a fetch function — keeps this package isomorphic
    return null
  }

  set(key: string, value: unknown): void {
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs })
  }

  invalidate(key: string): void {
    this.cache.delete(key)
  }
}
