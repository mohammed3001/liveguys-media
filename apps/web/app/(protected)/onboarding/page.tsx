'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Step = 'role' | 'profile' | 'done'

export default function OnboardingPage() {
  const router   = useRouter()
  const supabase = createClient()
  const API      = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

  const [step,        setStep]        = useState<Step>('role')
  const [role,        setRole]        = useState<'viewer' | 'creator'>('viewer')
  const [displayName, setDisplayName] = useState('')
  const [username,    setUsername]    = useState('')
  const [bio,         setBio]         = useState('')
  const [loading,     setLoading]     = useState(false)
  const [error,       setError]       = useState<string | null>(null)

  async function handleRoleSelect(chosen: 'viewer' | 'creator') {
    setRole(chosen)
    if (chosen === 'viewer') {
      // Viewers skip profile setup — just ensure a minimal profile exists
      setLoading(true)
      const { data: { session } } = await supabase.auth.getSession()
      const email = session?.user.email ?? ''
      await supabase.from('profiles').upsert({
        user_id:      session?.user.id,
        display_name: email.split('@')[0],
        username:     `user_${session?.user.id?.slice(0, 8)}`,
        is_creator:   false,
        updated_at:   new Date().toISOString(),
      }, { onConflict: 'user_id', ignoreDuplicates: true })
      router.push('/')
      return
    }
    setStep('profile')
  }

  async function handleCreatorSetup(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.push('/auth/login'); return }

    const res = await fetch(`${API}/api/profiles/become-creator`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body:    JSON.stringify({ displayName, username: username.toLowerCase(), bio }),
    })

    const json = await res.json() as { data?: unknown; error?: { message: string } }

    if (!res.ok) {
      setError(json.error?.message ?? 'Failed to create profile')
      setLoading(false)
      return
    }

    setStep('done')
  }

  if (step === 'role') {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-white">Welcome to liveguys</h1>
            <p className="text-gray-400 mt-2 text-sm">How do you want to use the platform?</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={() => handleRoleSelect('viewer')}
              disabled={loading}
              className="bg-gray-900 hover:input-glass hover:border-gray-600 rounded-2xl p-6 text-left transition-all group"
            >
              <div className="text-3xl mb-3">👀</div>
              <div className="text-white font-semibold">Watch &amp; Interact</div>
              <div className="text-gray-500 text-xs mt-1">Follow creators, send gifts, subscribe</div>
            </button>
            <button
              onClick={() => handleRoleSelect('creator')}
              disabled={loading}
              className="bg-gray-900 hover:bg-gray-800 border border-red-800 hover:border-red-600 rounded-2xl p-6 text-left transition-all"
            >
              <div className="text-3xl mb-3">🎥</div>
              <div className="text-white font-semibold">Create &amp; Earn</div>
              <div className="text-gray-500 text-xs mt-1">Stream live, post content, get paid</div>
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (step === 'profile') {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Set up your creator profile</h1>
            <p className="text-gray-400 mt-1 text-sm">This is how fans will find you</p>
          </div>
          <form onSubmit={handleCreatorSetup} className="space-y-4">
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">Display name</label>
              <input
                required value={displayName} onChange={e => setDisplayName(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                placeholder="Your name"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">Username</label>
              <div className="relative">
                <span className="absolute left-4 top-3 text-gray-500 text-sm">@</span>
                <input
                  required value={username} onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 pl-8 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                  placeholder="yourname"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">Bio</label>
              <textarea
                required rows={3} value={bio} onChange={e => setBio(e.target.value)}
                minLength={10} maxLength={300}
                className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                placeholder="Tell your fans about yourself…"
              />
              <p className="text-gray-600 text-xs mt-1 text-right">{bio.length}/300</p>
            </div>
            {error && (
              <div role="alert" className="bg-red-950 border border-red-800 text-red-300 text-sm rounded-xl px-4 py-3">
                {error}
              </div>
            )}
            <button
              type="submit" disabled={loading}
              className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-semibold rounded-xl py-3 text-sm transition-colors"
            >
              {loading ? 'Setting up…' : 'Create profile'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  // step === 'done'
  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="text-5xl">🎉</div>
        <h1 className="text-2xl font-bold text-white">You&apos;re all set!</h1>
        <p className="text-gray-400 text-sm">
          Your creator account is ready. Complete identity verification to unlock monetization.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => router.push('/kyc')}
            className="flex-1 bg-red-600 hover:bg-red-500 text-white font-semibold rounded-xl py-3 text-sm transition-colors"
          >
            Verify identity
          </button>
          <button
            onClick={() => router.push('/')}
            className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold rounded-xl py-3 text-sm transition-colors"
          >
            Do it later
          </button>
        </div>
      </div>
    </div>
  )
}
