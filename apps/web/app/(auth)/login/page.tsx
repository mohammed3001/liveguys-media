'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

function LoginForm() {
  const router     = useRouter()
  const params     = useSearchParams()
  const redirectTo = params.get('redirectTo') ?? '/'
  const supabase   = createClient()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })

    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    router.push(redirectTo)
    router.refresh()
  }

  return (
    <div className="glass rounded-2xl p-8">
      <h2 className="text-xl font-bold text-white mb-6">Sign in</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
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
            placeholder="••••••••"
          />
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
          type="submit"
          disabled={loading}
          className="btn-primary w-full py-3"
          aria-busy={loading}
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="text-center text-sm mt-6" style={{ color: 'var(--color-text-muted)' }}>
        Don&apos;t have an account?{' '}
        <Link href="/signup" className="font-medium transition-colors"
          style={{ color: 'var(--color-brand-purple)' }}>
          Sign up free
        </Link>
      </p>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="glass rounded-2xl p-8 animate-pulse">
        <div className="h-5 rounded w-20 mb-6" style={{ background: 'var(--color-glass-300)' }} />
        <div className="space-y-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-10 rounded-lg" style={{ background: 'var(--color-glass-200)' }} />
          ))}
        </div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  )
}
