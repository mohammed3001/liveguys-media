import Link from 'next/link'

interface Eligibility {
  can_monetize:      boolean
  can_stream:        boolean
  can_adult_content: boolean
  can_payout:        boolean
}

interface Props {
  kycStatus:        string
  operationalState: string
  eligibility:      Eligibility | null
}

const TILES = [
  { key: 'can_monetize',      label: 'Monetization',      icon: '💰', desc: 'Subscriptions, PPV, tips'     },
  { key: 'can_stream',        label: 'Go Live',            icon: '📡', desc: 'Start a live stream'          },
  { key: 'can_payout',        label: 'Payouts',            icon: '💸', desc: 'Withdraw your earnings'       },
  { key: 'can_adult_content', label: 'Adult Content',      icon: '🔞', desc: 'Content for 18+ audience'    },
] as const

const STATE_BADGE: Record<string, { label: string; className: string }> = {
  active:      { label: 'Active',      className: 'bg-green-900/50 text-green-400' },
  frozen:      { label: 'Frozen',      className: 'bg-blue-900/50 text-blue-400' },
  restricted:  { label: 'Restricted',  className: 'bg-yellow-900/50 text-yellow-400' },
  pending_kyc: { label: 'Pending KYC', className: 'bg-orange-900/50 text-orange-400' },
  suspended:   { label: 'Suspended',   className: 'bg-red-900/50 text-red-400' },
}

export function EligibilityStatus({ kycStatus, operationalState, eligibility }: Props) {
  const badge = STATE_BADGE[operationalState] ?? STATE_BADGE.active

  return (
    <div className="bg-gray-900 rounded-2xl border border-gray-800 p-6 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-gray-400">Account eligibility</h2>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {TILES.map(tile => {
          const enabled = eligibility?.[tile.key] ?? false
          return (
            <div
              key={tile.key}
              className={`rounded-xl p-4 border transition-colors ${
                enabled
                  ? 'bg-green-950/30 border-green-800/50'
                  : 'bg-gray-800/30 border-gray-700/50'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-lg" aria-hidden>{tile.icon}</span>
                <span className={`text-sm font-medium ${enabled ? 'text-white' : 'text-gray-500'}`}>
                  {tile.label}
                </span>
                {enabled && (
                  <span className="ml-auto text-green-500 text-xs" aria-label="enabled">✓</span>
                )}
              </div>
              <p className={`text-xs ${enabled ? 'text-gray-400' : 'text-gray-600'}`}>{tile.desc}</p>
            </div>
          )
        })}
      </div>

      {kycStatus !== 'approved' && (
        <p className="text-xs text-gray-500 border-t border-gray-800 pt-4">
          Complete identity verification to unlock monetization and payouts.{' '}
          <Link href="/kyc" className="text-red-400 hover:text-red-300 transition-colors">
            Start now →
          </Link>
        </p>
      )}
    </div>
  )
}
