import { supabase } from './supabase'

// Module-level cache: key → { value, expiresAt }
const cache = new Map<string, { value: number; expiresAt: number }>()
const TTL_MS = 5 * 60 * 1000

const DEFAULTS: Record<string, number> = {
  'platform.commission_pct':        15,
  'platform.subscription_fee_pct':  20,
  'platform.ppv_fee_pct':           20,
  'platform.tip_fee_pct':           15,
  'platform.credits_per_usd':       100,
  'platform.min_payout_usd':        20,
}

export async function getPlatformConfig(key: string): Promise<number> {
  const cached = cache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.value

  const { data } = await supabase
    .from('app_config')
    .select('value')
    .eq('key', key)
    .single()

  const value = data ? Number((data as Record<string, unknown>).value) : (DEFAULTS[key] ?? 0)
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS })
  return value
}

export function clearConfigCache(): void {
  cache.clear()
}
