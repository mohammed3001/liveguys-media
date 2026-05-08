// Bulk reindex all entities into Meilisearch.
// Run with: pnpm run reindex (from services/api/)

import { createClient } from '@supabase/supabase-js'
import { MeiliSearch } from 'meilisearch'
import { INDEXES, initSearchIndexes } from '../lib/search'

const SUPABASE_URL  = process.env.SUPABASE_URL              ?? ''
const SUPABASE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const MEILI_URL     = process.env.MEILI_URL                 ?? 'http://localhost:7700'
const MEILI_KEY     = process.env.MEILI_MASTER_KEY          ?? 'devmasterkey'
const BATCH         = 100

const db    = createClient(SUPABASE_URL, SUPABASE_KEY)
const meili = new MeiliSearch({ host: MEILI_URL, apiKey: MEILI_KEY })

async function reindexPosts() {
  console.log('[reindex] posts...')
  let offset = 0
  let total  = 0

  while (true) {
    const { data, error } = await db
      .from('posts')
      .select('id, type, caption, thumbnail_url, creator_id, view_count, like_count, published_at, profiles:creator_id(username, display_name)')
      .eq('visibility', 'public')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('published_at', { ascending: false })
      .range(offset, offset + BATCH - 1)

    if (error) { console.error('[reindex] posts error:', error.message); break }
    if (!data || data.length === 0) break

    const docs = data.map(r => {
      const row     = r as Record<string, unknown>
      const profile = row.profiles as Record<string, string> | null
      return {
        id:                   row.id,
        type:                 row.type,
        caption:              (row.caption as string | null) ?? '',
        thumbnail_url:        (row.thumbnail_url as string | null) ?? null,
        creator_id:           row.creator_id,
        creator_username:     profile?.username     ?? '',
        creator_display_name: profile?.display_name ?? '',
        view_count:           (row.view_count  as number) ?? 0,
        like_count:           (row.like_count  as number) ?? 0,
        published_at:         row.published_at,
      }
    })

    await meili.index(INDEXES.POSTS).addDocuments(docs)
    total  += docs.length
    offset += BATCH
    console.log(`[reindex]   posts: ${total} indexed`)
    if (data.length < BATCH) break
  }

  console.log(`[reindex] posts done: ${total} total`)
}

async function reindexCreators() {
  console.log('[reindex] creators...')
  let offset = 0
  let total  = 0

  while (true) {
    const { data, error } = await db
      .from('profiles')
      .select('user_id, username, display_name, bio, avatar_url, follower_count, is_verified, is_creator')
      .eq('is_creator', true)
      .order('follower_count', { ascending: false })
      .range(offset, offset + BATCH - 1)

    if (error) { console.error('[reindex] creators error:', error.message); break }
    if (!data || data.length === 0) break

    // Check which creators are live
    const userIds = data.map(r => (r as Record<string, unknown>).user_id as string)
    const { data: liveSessions } = await db
      .from('live_sessions')
      .select('creator_id')
      .eq('status', 'live')
      .in('creator_id', userIds)
    const liveSet = new Set((liveSessions ?? []).map((s: Record<string, unknown>) => s.creator_id as string))

    const docs = data.map(r => {
      const row = r as Record<string, unknown>
      return {
        id:             row.user_id,
        username:       (row.username     as string) ?? '',
        display_name:   (row.display_name as string) ?? '',
        bio:            (row.bio          as string | null) ?? null,
        avatar_url:     (row.avatar_url   as string | null) ?? null,
        follower_count: (row.follower_count as number) ?? 0,
        is_verified:    (row.is_verified  as boolean) ?? false,
        is_live:        liveSet.has(row.user_id as string),
      }
    })

    await meili.index(INDEXES.CREATORS).addDocuments(docs)
    total  += docs.length
    offset += BATCH
    console.log(`[reindex]   creators: ${total} indexed`)
    if (data.length < BATCH) break
  }

  console.log(`[reindex] creators done: ${total} total`)
}

async function reindexStreams() {
  console.log('[reindex] live streams...')

  const { data, error } = await db
    .from('live_sessions')
    .select('id, title, creator_id, viewer_count, started_at, profiles:creator_id(username, display_name)')
    .eq('status', 'live')
    .order('viewer_count', { ascending: false })

  if (error) { console.error('[reindex] streams error:', error.message); return }

  const docs = (data ?? []).map(r => {
    const row     = r as Record<string, unknown>
    const profile = row.profiles as Record<string, string> | null
    return {
      id:                   row.id,
      title:                (row.title as string) ?? '',
      creator_id:           row.creator_id,
      creator_username:     profile?.username     ?? '',
      creator_display_name: profile?.display_name ?? '',
      viewer_count:         (row.viewer_count as number) ?? 0,
      started_at:           row.started_at,
    }
  })

  if (docs.length > 0) {
    await meili.index(INDEXES.STREAMS).addDocuments(docs)
  }

  console.log(`[reindex] streams done: ${docs.length} live streams indexed`)
}

async function main() {
  console.log('[reindex] initializing indexes...')
  await initSearchIndexes()

  await reindexPosts()
  await reindexCreators()
  await reindexStreams()

  console.log('[reindex] complete ✅')
  process.exit(0)
}

main().catch(err => {
  console.error('[reindex] fatal:', err)
  process.exit(1)
})
