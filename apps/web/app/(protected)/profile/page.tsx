import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { EligibilityStatus } from '@/components/eligibility-status'

export default async function ProfilePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const [{ data: profile }, { data: dbUser }, { data: eligibility }, { data: wallet }] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', user.id).single(),
      supabase.from('users').select('role, kyc_status, operational_state, country_code').eq('id', user.id).single(),
      supabase.from('creator_eligibility').select('*').eq('user_id', user.id).single(),
      supabase.from('wallets').select('balance_credits, balance_payable_usd').eq('user_id', user.id).single(),
    ])

  if (!profile) redirect('/onboarding')

  const progress = profile.onboarding_progress as Record<string, boolean> ?? {}

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-gray-800 flex items-center justify-center text-2xl">
            {profile.display_name?.[0]?.toUpperCase() ?? '?'}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">{profile.display_name}</h1>
            <p className="text-gray-500 text-sm">@{profile.username}</p>
            <span className={`inline-block text-xs px-2 py-0.5 rounded-full mt-1 ${
              dbUser?.role === 'creator' ? 'bg-indigo-900/50 text-indigo-300' : 'bg-gray-800 text-gray-400'
            }`}>
              {dbUser?.role}
            </span>
          </div>
        </div>
        <Link
          href="/profile/edit"
          className="bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 rounded-xl transition-colors"
        >
          Edit profile
        </Link>
      </div>

      {/* Eligibility */}
      {dbUser?.role === 'creator' && (
        <EligibilityStatus
          kycStatus={dbUser.kyc_status}
          operationalState={dbUser.operational_state}
          eligibility={eligibility}
        />
      )}

      {/* Wallet */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm text-gray-400 font-medium mb-4">Wallet</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-2xl font-bold text-white">
              {wallet?.balance_credits?.toLocaleString() ?? 0}
            </div>
            <div className="text-gray-500 text-xs mt-0.5">Credits</div>
          </div>
          {dbUser?.role === 'creator' && (
            <div>
              <div className="text-2xl font-bold text-green-400">
                ${Number(wallet?.balance_payable_usd ?? 0).toFixed(2)}
              </div>
              <div className="text-gray-500 text-xs mt-0.5">Payable (USD)</div>
            </div>
          )}
        </div>
        <Link
          href="/wallet/topup"
          className="mt-4 block w-full bg-red-600 hover:bg-red-500 text-white text-sm font-semibold text-center rounded-xl py-2.5 transition-colors"
        >
          Add credits
        </Link>
      </div>

      {/* Onboarding checklist (creators) */}
      {dbUser?.role === 'creator' && (
        <div className="glass rounded-2xl p-6">
          <h2 className="text-sm text-gray-400 font-medium mb-4">Setup checklist</h2>
          <ul className="space-y-3">
            {[
              { key: 'profile_complete',  label: 'Complete your profile',     href: '/profile/edit' },
              { key: 'kyc_submitted',     label: 'Submit identity verification', href: '/kyc' },
              { key: 'kyc_approved',      label: 'KYC approved — monetization unlocked', href: '/kyc' },
              { key: 'payout_method_set', label: 'Set payout method',         href: '/settings/payout' },
            ].map(item => (
              <li key={item.key} className="flex items-center gap-3">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${
                  progress[item.key] ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-600'
                }`}>
                  {progress[item.key] ? '✓' : '○'}
                </span>
                {progress[item.key] ? (
                  <span className="text-sm text-gray-400 line-through">{item.label}</span>
                ) : (
                  <Link href={item.href} className="text-sm text-white hover:text-red-400 transition-colors">
                    {item.label} →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
