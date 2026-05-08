import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

interface Props {
  params: Promise<{ postId: string }>
}

export default async function PostRedirectPage({ params }: Props) {
  const { postId } = await params
  const supabase   = await createClient()

  const { data } = await supabase
    .from('posts')
    .select('id, profiles:creator_id(username)')
    .eq('id', postId)
    .is('deleted_at', null)
    .single()

  if (!data) notFound()

  const p        = data as Record<string, unknown>
  const profile  = p.profiles as Record<string, unknown> | null
  const username = profile?.username as string | undefined

  if (!username) notFound()

  redirect(`/${username}/p/${postId}`)
}
