import { createClient } from '@/lib/supabase/server'
import { ArrowRightIcon } from 'lucide-react'
import { AddRuleButton, EditRuleButton } from './routing-actions'

interface RoutingRule {
  id: string
  priority: number
  name: string
  is_active: boolean
  conditions: Record<string, string[]>
  gateway_code: string
  fallback_gateway_codes: string[]
  created_at: string
}

function ConditionBadges({ conditions }: { conditions: Record<string, string[]> }) {
  const entries = Object.entries(conditions)
  if (entries.length === 0) return <span className="text-gray-500 text-xs">Catch-all</span>
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map(([key, values]) => (
        <span key={key} className="bg-gray-800 text-gray-300 text-xs px-2 py-0.5 rounded font-mono">
          {key}: {Array.isArray(values) ? values.join(', ') : String(values)}
        </span>
      ))}
    </div>
  )
}

function GatewayChain({ primary, fallbacks }: { primary: string; fallbacks: string[] }) {
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <span className="bg-indigo-600 text-white text-xs px-2 py-0.5 rounded font-mono font-semibold">
        {primary}
      </span>
      {fallbacks.map((fb) => (
        <span key={fb} className="flex items-center gap-1">
          <ArrowRightIcon className="w-3 h-3 text-gray-600" />
          <span className="bg-gray-700 text-gray-300 text-xs px-2 py-0.5 rounded font-mono">{fb}</span>
        </span>
      ))}
    </div>
  )
}

export default async function PaymentRoutingPage() {
  const supabase = await createClient()
  const { data: rules } = await supabase
    .from('payment_routing_rules')
    .select('*')
    .order('priority', { ascending: true })

  const rows = (rules ?? []) as RoutingRule[]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Payment Routing Rules</h1>
          <p className="text-gray-400 mt-1 text-sm">
            Rules are evaluated in priority order. First match wins; fallbacks tried on failure.
          </p>
        </div>
        <AddRuleButton />
      </div>

      <div className="glass-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3 w-16">Priority</th>
              <th className="text-left px-5 py-3">Name</th>
              <th className="text-left px-5 py-3">Conditions</th>
              <th className="text-left px-5 py-3">Gateway Chain</th>
              <th className="text-left px-5 py-3 w-24">Status</th>
              <th className="px-5 py-3 w-20"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((rule) => (
              <tr key={rule.id} className="hover:bg-gray-800/50 transition-colors">
                <td className="px-5 py-4">
                  <span className="bg-gray-700 text-gray-200 text-xs font-mono px-2 py-1 rounded">
                    #{rule.priority}
                  </span>
                </td>
                <td className="px-5 py-4 text-white font-medium">{rule.name}</td>
                <td className="px-5 py-4">
                  <ConditionBadges conditions={rule.conditions} />
                </td>
                <td className="px-5 py-4">
                  <GatewayChain primary={rule.gateway_code} fallbacks={rule.fallback_gateway_codes} />
                </td>
                <td className="px-5 py-4">
                  {rule.is_active ? (
                    <span className="bg-green-900/50 text-green-400 text-xs px-2 py-0.5 rounded-full">Active</span>
                  ) : (
                    <span className="bg-gray-800 text-gray-500 text-xs px-2 py-0.5 rounded-full">Inactive</span>
                  )}
                </td>
                <td className="px-5 py-4 text-right">
                  <EditRuleButton rule={rule} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-gray-500">
                  No routing rules configured.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="glass-card p-5 text-sm text-gray-400 space-y-1">
        <p className="text-gray-300 font-medium mb-2">How routing works</p>
        <p>1. Rules are sorted by <span className="text-white font-mono">priority</span> (lowest number = evaluated first).</p>
        <p>2. Each rule matches on <span className="text-white font-mono">countries</span> and/or <span className="text-white font-mono">currencies</span>.</p>
        <p>3. On gateway failure, fallbacks are tried left to right automatically.</p>
        <p>4. A catch-all rule (no conditions) should always exist as the last fallback.</p>
      </div>
    </div>
  )
}
