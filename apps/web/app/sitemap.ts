import type { MetadataRoute } from 'next'
import { createClient } from '@/lib/supabase/server'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'

export const revalidate = 3600 // regenerate every hour

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = await createClient()

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL,              lastModified: new Date(), changeFrequency: 'daily',   priority: 1.0 },
    { url: `${SITE_URL}/events`,  lastModified: new Date(), changeFrequency: 'hourly',  priority: 0.9 },
  ]

  // Public creator profiles
  const { data: profiles } = await supabase
    .from('profiles')
    .select('username, updated_at')
    .order('updated_at', { ascending: false })
    .limit(5000)

  const profileRoutes: MetadataRoute.Sitemap = (profiles ?? []).map(p => {
    const r = p as Record<string, unknown>
    return {
      url:             `${SITE_URL}/${r.username as string}`,
      lastModified:    new Date(r.updated_at as string),
      changeFrequency: 'weekly' as const,
      priority:        0.8,
    }
  })

  // Public posts
  const { data: posts } = await supabase
    .from('posts')
    .select(`
      id, updated_at,
      profiles:creator_id ( username )
    `)
    .eq('visibility', 'public')
    .eq('moderation_status', 'approved')
    .is('deleted_at', null)
    .order('published_at', { ascending: false })
    .limit(10000)

  const postRoutes: MetadataRoute.Sitemap = (posts ?? []).map(p => {
    const r       = p as Record<string, unknown>
    const profile = (r.profiles as Record<string, unknown>) ?? {}
    const username = profile.username as string
    return {
      url:             `${SITE_URL}/${username}/p/${r.id as string}`,
      lastModified:    new Date(r.updated_at as string),
      changeFrequency: 'monthly' as const,
      priority:        0.6,
    }
  })

  // Upcoming published events
  const { data: events } = await supabase
    .from('events')
    .select('id, updated_at')
    .eq('status', 'published')
    .gte('starts_at', new Date().toISOString())
    .order('starts_at', { ascending: true })
    .limit(1000)

  const eventRoutes: MetadataRoute.Sitemap = (events ?? []).map(e => {
    const r = e as Record<string, unknown>
    return {
      url:             `${SITE_URL}/events/${r.id as string}`,
      lastModified:    new Date(r.updated_at as string),
      changeFrequency: 'daily' as const,
      priority:        0.7,
    }
  })

  return [...staticRoutes, ...profileRoutes, ...postRoutes, ...eventRoutes]
}
