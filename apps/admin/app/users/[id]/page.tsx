import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { AdminActionForm } from './admin-action-form'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function UserDetailPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()

  const { data: { user: admin } } = await supabase.auth.getUser()
  if (!admin) redirect('/auth/login')

  const { data: adminUser } = await supabase
    .from('users').select('role').eq('id', admin.id).single()
  if (adminUser?.role !== 'admin') redirect('/')

  const [
    { data: targetUser },
    { data: profile },
    { data: eligibility },
    { data: wallet },
    { data: submissions },
    { data: auditLogs },
  ] = await Promise.all([
    supabase.from('users')
      .select('id, role, kyc_status, operational_state, is_frozen, is_active, country_code, created_at')
      .eq('id', id).single(),
    supabase.from('profiles')
      .select('display_name, username, bio, avatar_url, is_verified, onboarding_progress')
      .eq('user_id', id).maybeSingle(),
    supabase.from('creator_eligibility')
      .select('can_monetize, can_stream, can_payout, can_adult_content')
      .eq('user_id', id).maybeSingle(),
    supabase.from('wallets')
      .select('balance_credits, balance_payable_usd')
      .eq('user_id', id).maybeSingle(),
    supabase.from('kyc_submissions')
      .select('id, status, submitted_at, reviewed_at, face_match_score, liveness_score, retry_count')
      .eq('user_id', id)
      .order('submitted_at', { ascending: false })
      .limit(5),
    supabase.from('admin_audit_logs')
      .select('id, action, actor_type, before, after, created_at, reason')
      .eq('target_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  if (!targetUser) notFound()

  const isFrozen    = targetUser.is_frozen
  const isSuspended = targetUser.operational_state === 'suspended'
  const kycApproved = targetUser.kyc_status === 'approved'
  const isVerified  = profile?.is_verified ?? false

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/users" className="text-gray-500 hover:text-white transition-colors text-sm">
          ← Users
        </Link>
        <span className="text-gray-700">/</span>
        <h1 className="text-white font-semibold">{profile?.display_name ?? 'Unknown'}</h1>
        <span className="text-gray-500 text-sm">@{profile?.username ?? '—'}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column — user info */}
        <div className="lg:col-span-2 space-y-6">

          {/* Identity */}
          <Section title="Identity">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <Field label="User ID"    value={<code className="text-xs text-gray-400 font-mono">{targetUser.id}</code>} />
              <Field label="Role"       value={<RoleBadge role={targetUser.role} />} />
              <Field label="KYC status" value={<KycBadge status={targetUser.kyc_status} />} />
              <Field label="State"      value={<StateBadge state={targetUser.operational_state} />} />
              <Field label="Country"    value={targetUser.country_code ?? '—'} />
              <Field label="Joined"     value={new Date(targetUser.created_at).toLocaleDateString()} />
            </dl>
          </Section>

          {/* Wallet */}
          <Section title="Wallet">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <Field label="Credits"       value={(wallet?.balance_credits ?? 0).toLocaleString()} />
              <Field label="Payable (USD)" value={`$${Number(wallet?.balance_payable_usd ?? 0).toFixed(2)}`} />
            </dl>
          </Section>

          {/* Eligibility */}
          {eligibility && (
            <Section title="Creator eligibility">
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['can_monetize',      'Monetization'],
                  ['can_stream',        'Go Live'],
                  ['can_payout',        'Payouts'],
                  ['can_adult_content', 'Adult Content'],
                ] as const).map(([key, label]) => (
                  <div key={key} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                    eligibility[key] ? 'bg-green-950/40 text-green-400' : 'bg-gray-800/40 text-gray-500'
                  }`}>
                    <span>{eligibility[key] ? '✓' : '✗'}</span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* KYC submissions */}
          {submissions && submissions.length > 0 && (
            <Section title="KYC submissions">
              <div className="space-y-2">
                {submissions.map(s => (
                  <div key={s.id} className="bg-gray-800/30 rounded-lg px-4 py-3 text-xs grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-gray-500 mb-0.5">Status</div>
                      <KycBadge status={s.status} />
                    </div>
                    <div>
                      <div className="text-gray-500 mb-0.5">Submitted</div>
                      <div className="text-gray-300">{new Date(s.submitted_at).toLocaleDateString()}</div>
                    </div>
                    {s.face_match_score != null && (
                      <div>
                        <div className="text-gray-500 mb-0.5">Face match</div>
                        <div className="text-gray-300">{Math.round(Number(s.face_match_score) * 100)}%</div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Audit log */}
          {auditLogs && auditLogs.length > 0 && (
            <Section title="Audit log">
              <div className="space-y-1.5">
                {auditLogs.map(log => (
                  <div key={log.id} className="bg-gray-800/20 rounded-lg px-3 py-2.5 text-xs flex items-start gap-3">
                    <div className="flex-1">
                      <span className="text-white font-medium">{log.action}</span>
                      {log.reason && (
                        <span className="text-gray-500 ml-2">— {log.reason}</span>
                      )}
                    </div>
                    <div className="text-gray-600 shrink-0">
                      {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>

        {/* Right column — admin actions */}
        <div className="space-y-4">
          <div className="glass-card p-4">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Admin actions</h2>
            <div className="space-y-3">

              {/* Freeze / Unfreeze */}
              <AdminActionForm
                userId={id}
                action={isFrozen ? 'unfreeze' : 'freeze'}
                label={isFrozen ? 'Unfreeze account' : 'Freeze account'}
                buttonClass={isFrozen
                  ? 'bg-blue-900/40 hover:bg-blue-900/60 text-blue-300 border-blue-800/50'
                  : 'bg-yellow-900/40 hover:bg-yellow-900/60 text-yellow-300 border-yellow-800/50'}
                reasonPlaceholder={isFrozen
                  ? 'Reason for unfreezing this account…'
                  : 'Reason for freezing this account…'}
              />

              {/* Suspend / Unsuspend */}
              <AdminActionForm
                userId={id}
                action={isSuspended ? 'unban' : 'ban'}
                label={isSuspended ? 'Lift suspension' : 'Suspend account'}
                buttonClass={isSuspended
                  ? 'bg-green-900/40 hover:bg-green-900/60 text-green-300 border-green-800/50'
                  : 'bg-red-900/40 hover:bg-red-900/60 text-red-300 border-red-800/50'}
                reasonPlaceholder={isSuspended
                  ? 'Reason for lifting suspension…'
                  : 'Reason for suspending this account…'}
              />

              {/* Verify / Unverify */}
              <AdminActionForm
                userId={id}
                action={isVerified ? 'unverify' : 'verify'}
                label={isVerified ? 'Remove verified badge' : 'Grant verified badge'}
                buttonClass={isVerified
                  ? 'bg-gray-800/40 hover:bg-gray-700/60 text-gray-300 border-gray-700/50'
                  : 'bg-blue-900/40 hover:bg-blue-900/60 text-blue-300 border-blue-800/50'}
                reasonPlaceholder={isVerified
                  ? 'Reason for removing verification…'
                  : 'Reason for granting verified badge…'}
              />

              {/* KYC override */}
              {!kycApproved && (
                <AdminActionForm
                  userId={id}
                  action="kyc-override"
                  label="Override KYC → Approved"
                  buttonClass="bg-purple-900/40 hover:bg-purple-900/60 text-purple-300 border-purple-800/50"
                  reasonPlaceholder="Reason for manual KYC approval…"
                />
              )}
              {kycApproved && (
                <AdminActionForm
                  userId={id}
                  action="kyc-override-reject"
                  label="Override KYC → Rejected"
                  buttonClass="bg-orange-900/40 hover:bg-orange-900/60 text-orange-300 border-orange-800/50"
                  reasonPlaceholder="Reason for manually rejecting KYC…"
                />
              )}
            </div>
          </div>

          {/* Bio */}
          {profile?.bio && (
            <div className="glass-card p-4">
              <div className="text-xs text-gray-500 mb-2">Bio</div>
              <p className="text-gray-300 text-sm leading-relaxed">{profile.bio}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="glass-card p-5">
      <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">{title}</h2>
      {children}
    </div>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-500 text-xs mb-0.5">{label}</dt>
      <dd className="text-gray-200">{value}</dd>
    </div>
  )
}

function RoleBadge({ role }: { role: string }) {
  const styles: Record<string, string> = {
    admin:   'bg-red-900/40 text-red-300',
    creator: 'bg-indigo-900/40 text-indigo-300',
    viewer:  'bg-gray-800 text-gray-400',
  }
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${styles[role] ?? styles.viewer}`}>
      {role}
    </span>
  )
}

function KycBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    approved:      'bg-green-900/40 text-green-400',
    pending:       'bg-yellow-900/40 text-yellow-400',
    processing:    'bg-blue-900/40 text-blue-400',
    manual_review: 'bg-orange-900/40 text-orange-400',
    rejected:      'bg-red-900/40 text-red-400',
    expired:       'bg-gray-800 text-gray-500',
    none:          'bg-gray-800 text-gray-500',
  }
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${styles[status] ?? styles.none}`}>
      {status.replace('_', ' ')}
    </span>
  )
}

function StateBadge({ state }: { state: string }) {
  const styles: Record<string, string> = {
    active:      'bg-green-900/40 text-green-400',
    frozen:      'bg-blue-900/40 text-blue-400',
    restricted:  'bg-yellow-900/40 text-yellow-400',
    pending_kyc: 'bg-orange-900/40 text-orange-400',
    suspended:   'bg-red-900/40 text-red-400',
  }
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${styles[state] ?? styles.active}`}>
      {state.replace('_', ' ')}
    </span>
  )
}
