import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Check onboarding: if profile missing → redirect to onboarding
  // (skip if already on onboarding page to avoid infinite redirect)
  const { data: profile } = await supabase
    .from('profiles')
    .select('username, display_name, onboarding_progress')
    .eq('user_id', user.id)
    .single()

  const onboardingDone = profile?.username && profile?.display_name

  return <>{children}</>
}
