'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Mail } from 'lucide-react'

export default function SignupPage() {
  const router   = useRouter()
  const supabase = createClient()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [dob,      setDob]      = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const [success,  setSuccess]  = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!dob) { setError('Date of birth is required'); return }

    const ageYears = (Date.now() - new Date(dob).getTime()) / (1000 * 60 * 60 * 24 * 365.25)
    if (ageYears < 18) { setError('You must be at least 18 years old to create an account'); return }
    if (password !== confirm) { setError('Passwords do not match'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }

    setLoading(true)

    const { error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { date_of_birth: dob },
      },
    })

    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    setSuccess(true)
    setLoading(false)
  }

  if (success) {
    return (
      <div className="glass rounded-2xl p-8 text-center space-y-5">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto"
          style={{ background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.3)' }}
        >
          <Mail size={24} style={{ color: 'var(--color-brand-purple)' }} />
        </div>
        <h2 className="text-xl font-bold text-white">Check your email</h2>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
          We sent a confirmation link to <span className="text-white font-medium">{email}</span>.
          Click it to activate your account.
        </p>
        <Link href="/login" className="block text-sm font-medium transition-colors"
          style={{ color: 'var(--color-brand-purple)' }}>
          ← Back to sign in
        </Link>
      </div>
    )
  }

  return (
    <div className="glass rounded-2xl p-8">
      <h2 className="text-xl font-bold text-white mb-6">Create account</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" htmlFor="dob"
            style={{ color: 'var(--color-text-muted)' }}>
            Date of birth
          </label>
          <input
            id="dob" type="date" required
            value={dob} onChange={e => setDob(e.target.value)}
            max={new Date(Date.now() - 18 * 365.25 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]}
            className="input-glass"
            aria-describedby="dob-hint"
          />
          <p id="dob-hint" className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
            Must be 18 or older to join.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" htmlFor="email"
            style={{ color: 'var(--color-text-muted)' }}>
            Email
          </label>
          <input
            id="email" type="email" required
            value={email} onChange={e => setEmail(e.target.value)}
            className="input-glass"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" htmlFor="password"
            style={{ color: 'var(--color-text-muted)' }}>
            Password
          </label>
          <input
            id="password" type="password" required
            value={password} onChange={e => setPassword(e.target.value)}
            className="input-glass"
            placeholder="Min. 8 characters"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" htmlFor="confirm"
            style={{ color: 'var(--color-text-muted)' }}>
            Confirm password
          </label>
          <input
            id="confirm" type="password" required
            value={confirm} onChange={e => setConfirm(e.target.value)}
            className="input-glass"
            placeholder="••••••••"
          />
        </div>

        <div className="flex items-start gap-3">
          <input
            id="terms" type="checkbox" required
            className="mt-0.5 h-4 w-4 rounded"
            style={{ accentColor: 'var(--color-brand-purple)' }}
          />
          <label htmlFor="terms" className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
            I agree to the{' '}
            <Link href="/terms" className="transition-colors" style={{ color: 'var(--color-brand-purple)' }}>
              Terms
            </Link>
            {' '}and{' '}
            <Link href="/privacy" className="transition-colors" style={{ color: 'var(--color-brand-purple)' }}>
              Privacy Policy
            </Link>
          </label>
        </div>

        {error != null && (
          <div
            role="alert"
            className="text-sm rounded-xl px-4 py-3"
            style={{
              background: 'rgba(239,68,68,0.12)',
              border: '1px solid rgba(239,68,68,0.25)',
              color: '#f87171',
            }}
          >
            {error}
          </div>
        )}

        <button
          type="submit" disabled={loading}
          className="btn-primary w-full py-3"
          aria-busy={loading}
        >
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-sm mt-6" style={{ color: 'var(--color-text-muted)' }}>
        Already have an account?{' '}
        <Link href="/login" className="font-medium transition-colors"
          style={{ color: 'var(--color-brand-purple)' }}>
          Sign in
        </Link>
      </p>
    </div>
  )
}
