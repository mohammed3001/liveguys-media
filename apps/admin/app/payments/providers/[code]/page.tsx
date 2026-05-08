import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { GatewayToggle } from './gateway-toggle'

interface Props {
  params: Promise<{ code: string }>
}

interface Gateway {
  code: string
  name: string
  type: string
  is_active: boolean
  priority: number
  supported_countries: string[]
  supported_currencies: string[]
  supported_operations: string[]
  docs_url: string | null
  created_at: string
  updated_at: string
}

export default async function GatewayConfigurePage({ params }: Props) {
  const { code } = await params
  const supabase  = await createClient()

  const { data } = await supabase
    .from('payment_gateways')
    .select('*')
    .eq('code', code)
    .single()

  if (!data) notFound()
  const gw = data as unknown as Gateway

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href="/payments/providers" className="text-gray-400 hover:text-white transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-white">{gw.name}</h1>
          <p className="text-gray-400 text-sm font-mono mt-0.5">{gw.code}</p>
        </div>
      </div>

      {/* Status toggle */}
      <div className="glass-card p-5 flex items-center justify-between">
        <div>
          <div className="text-white font-medium">Gateway Status</div>
          <div className="text-gray-400 text-sm mt-0.5">
            {gw.is_active ? 'Currently accepting payments' : 'Gateway is disabled'}
          </div>
        </div>
        <GatewayToggle code={gw.code} isActive={gw.is_active} />
      </div>

      {/* Details */}
      <div className="glass-card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Details</h2>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-gray-500 mb-1">Type</dt>
            <dd className="text-white capitalize">{gw.type.replace('_', ' ')}</dd>
          </div>
          <div>
            <dt className="text-gray-500 mb-1">Priority</dt>
            <dd className="text-white font-mono">#{gw.priority}</dd>
          </div>
        </div>

        <div>
          <dt className="text-gray-500 mb-2 text-sm">Supported Countries</dt>
          <dd className="flex flex-wrap gap-1.5">
            {gw.supported_countries.length === 0
              ? <span className="text-gray-500 text-sm">All countries</span>
              : gw.supported_countries.map(c => (
                  <span key={c} className="bg-gray-800 text-gray-200 text-xs px-2 py-0.5 rounded font-mono">{c}</span>
                ))
            }
          </dd>
        </div>

        <div>
          <dt className="text-gray-500 mb-2 text-sm">Supported Currencies</dt>
          <dd className="flex flex-wrap gap-1.5">
            {gw.supported_currencies.map(c => (
              <span key={c} className="bg-gray-800 text-gray-200 text-xs px-2 py-0.5 rounded font-mono">{c}</span>
            ))}
          </dd>
        </div>

        <div>
          <dt className="text-gray-500 mb-2 text-sm">Supported Operations</dt>
          <dd className="flex flex-wrap gap-1.5">
            {gw.supported_operations.map(op => (
              <span key={op} className="bg-blue-950 text-blue-300 text-xs px-2 py-0.5 rounded">{op}</span>
            ))}
          </dd>
        </div>

        {gw.docs_url && (
          <div>
            <dt className="text-gray-500 mb-1 text-sm">Documentation</dt>
            <dd>
              <a href={gw.docs_url} target="_blank" rel="noreferrer"
                className="text-purple-400 hover:text-purple-300 text-sm transition-colors">
                {gw.docs_url} ↗
              </a>
            </dd>
          </div>
        )}

        <div className="pt-2 border-t border-gray-800 grid grid-cols-2 gap-4 text-xs text-gray-500">
          <div>Added {new Date(gw.created_at).toLocaleDateString()}</div>
          <div>Updated {new Date(gw.updated_at).toLocaleDateString()}</div>
        </div>
      </div>

      <div className="glass-card p-5">
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">Environment Variables</h2>
        <p className="text-gray-400 text-sm mb-3">
          Gateway credentials are configured via server environment variables, not stored in the database.
          Contact your DevOps team to update the following variables for this gateway:
        </p>
        <div className="bg-gray-900 rounded-lg p-3 font-mono text-xs text-gray-300 space-y-1">
          <p className="text-gray-500"># Add to server environment:</p>
          <p>{gw.code.toUpperCase()}_API_KEY=</p>
          <p>{gw.code.toUpperCase()}_SECRET_KEY=</p>
          <p>{gw.code.toUpperCase()}_WEBHOOK_SECRET=</p>
        </div>
      </div>
    </div>
  )
}
