import { createClient } from '@/lib/supabase/server'
import { GatewayType } from '@liveguys/payment-types'
import clsx from 'clsx'

interface Gateway {
  code: string
  name: string
  type: GatewayType
  is_active: boolean
  priority: number
  supported_countries: string[]
  supported_currencies: string[]
  supported_operations: string[]
  docs_url: string
}

export default async function PaymentProvidersPage() {
  const supabase = await createClient()
  const { data: gateways } = await supabase
    .from('payment_gateways')
    .select('*')
    .order('type')
    .order('priority')

  const groups: Record<string, Gateway[]> = {
    local_iraqi: [],
    crypto: [],
    international: [],
  }

  for (const gw of (gateways ?? []) as Gateway[]) {
    groups[gw.type]?.push(gw)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-white">Payment Providers</h1>
        <span className="text-sm text-gray-400">{gateways?.length ?? 0} gateways configured</span>
      </div>

      {Object.entries(groups).map(([type, gws]) => gws.length > 0 && (
        <div key={type} className="mb-8">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
            {type.replace('_', ' ')}
          </h2>
          <div className="space-y-2">
            {gws.map(gw => (
              <div key={gw.code} className="glass-card p-4 flex items-center justify-between hover:border-gray-700 transition-colors">
                <div className="flex items-center gap-4">
                  <div className={clsx('w-2.5 h-2.5 rounded-full', gw.is_active ? 'bg-green-500' : 'bg-gray-600')} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{gw.name}</span>
                      <span className="text-xs text-gray-500 font-mono">{gw.code}</span>
                    </div>
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {gw.supported_currencies.map(c => (
                        <span key={c} className="text-xs bg-gray-800 text-gray-300 px-1.5 py-0.5 rounded">{c}</span>
                      ))}
                      {gw.supported_operations.map(op => (
                        <span key={op} className="text-xs bg-blue-950 text-blue-300 px-1.5 py-0.5 rounded">{op}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <a href={gw.docs_url} target="_blank" rel="noreferrer" className="text-xs text-gray-500 hover:text-gray-300">
                    Docs ↗
                  </a>
                  <a href={`/payments/providers/${gw.code}`} className="text-xs btn-ghost px-3 py-1.5 text-sm">
                    Configure
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
