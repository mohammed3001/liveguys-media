import type { IPaymentGateway, RoutingContext, RoutingRule } from '@liveguys/payment-types'
import { GatewayCode } from '@liveguys/payment-types'
import { redis } from '../lib/redis'
import { supabase } from '../lib/supabase'

import { ApsAdapter } from './adapters/aps.adapter'
import { CoinbaseAdapter } from './adapters/coinbase.adapter'
import {
  SwitchAdapter, AmwalAdapter, AreebaAdapter,
  YbServiceAdapter, TabadulAdapter, AlQasehAdapter,
  CryptomusAdapter, HeleketAdapter,
} from './adapters/stubs'

// ─── Registry ────────────────────────────────────────────────────────────────

const ADAPTERS = new Map<GatewayCode, IPaymentGateway>([
  [GatewayCode.APS,        new ApsAdapter()],
  [GatewayCode.SWITCH,     new SwitchAdapter()],
  [GatewayCode.AMWAL,      new AmwalAdapter()],
  [GatewayCode.AREEBA,     new AreebaAdapter()],
  [GatewayCode.YB_SERVICE, new YbServiceAdapter()],
  [GatewayCode.TABADUL,    new TabadulAdapter()],
  [GatewayCode.AL_QASEH,   new AlQasehAdapter()],
  [GatewayCode.COINBASE,   new CoinbaseAdapter()],
  [GatewayCode.CRYPTOMUS,  new CryptomusAdapter()],
  [GatewayCode.HELEKET,    new HeleketAdapter()],
])

export function getAdapter(code: GatewayCode): IPaymentGateway {
  const adapter = ADAPTERS.get(code)
  if (!adapter) throw new Error(`Unknown gateway code: ${code}`)
  return adapter
}

export function getAllAdapters(): IPaymentGateway[] {
  return Array.from(ADAPTERS.values())
}

// ─── Routing Engine ──────────────────────────────────────────────────────────

const RULES_CACHE_KEY = 'payment:routing_rules'
const RULES_TTL = 30 // seconds

async function loadRules(): Promise<RoutingRule[]> {
  const raw = await redis.get(RULES_CACHE_KEY)
  if (raw) return JSON.parse(raw) as RoutingRule[]

  const { data, error } = await supabase
    .from('payment_routing_rules')
    .select('*')
    .eq('is_active', true)
    .order('priority', { ascending: true })

  if (error) throw new Error(`Failed to load routing rules: ${error.message}`)

  const rules = (data ?? []) as RoutingRule[]
  await redis.setex(RULES_CACHE_KEY, RULES_TTL, JSON.stringify(rules))
  return rules
}

function matchesRule(rule: RoutingRule, ctx: RoutingContext): boolean {
  const c = rule.conditions
  if (c.countries && c.countries.length > 0 && !c.countries.includes(ctx.country)) return false
  if (c.operations && c.operations.length > 0 && !c.operations.includes(ctx.operationType)) return false
  if (c.currencies && c.currencies.length > 0 && !c.currencies.includes(ctx.currency)) return false
  if (c.userType && c.userType !== ctx.userType) return false
  if (c.contentType && c.contentType !== ctx.contentType) return false
  if (c.amountMin != null && ctx.amount < c.amountMin) return false
  if (c.amountMax != null && ctx.amount > c.amountMax) return false
  return true
}

export async function resolveGateway(ctx: RoutingContext): Promise<IPaymentGateway> {
  const rules = await loadRules()

  for (const rule of rules) {
    if (!matchesRule(rule, ctx)) continue

    const primary = ADAPTERS.get(rule.gatewayCode)
    if (primary && await primary.healthCheck()) return primary

    // Try fallbacks in order
    for (const fallbackCode of rule.fallbackGatewayCodes) {
      const fallback = ADAPTERS.get(fallbackCode)
      if (fallback && await fallback.healthCheck()) return fallback
    }
  }

  throw new Error(`No available gateway for context: ${JSON.stringify(ctx)}`)
}

export async function invalidateRulesCache(): Promise<void> {
  await redis.del(RULES_CACHE_KEY)
}
