import { MeiliSearch } from 'meilisearch'

const MEILI_URL = process.env.MEILI_URL       ?? 'http://localhost:7700'
const MEILI_KEY = process.env.MEILI_MASTER_KEY ?? 'devmasterkey'

let _client: MeiliSearch | null = null
function client(): MeiliSearch {
  if (!_client) _client = new MeiliSearch({ host: MEILI_URL, apiKey: MEILI_KEY })
  return _client
}

export const INDEXES = {
  POSTS:    'posts',
  CREATORS: 'creators',
  STREAMS:  'live_streams',
} as const

// ─── Document types ───────────────────────────────────────────────────────────

export interface PostDoc {
  id:                   string
  type:                 string
  caption:              string
  thumbnail_url:        string | null
  creator_id:           string
  creator_username:     string
  creator_display_name: string
  view_count:           number
  like_count:           number
  published_at:         string
}

export interface CreatorDoc {
  id:             string
  username:       string
  display_name:   string
  bio:            string | null
  avatar_url:     string | null
  follower_count: number
  is_verified:    boolean
  is_live:        boolean
}

export interface StreamDoc {
  id:                   string
  title:                string
  creator_id:           string
  creator_username:     string
  creator_display_name: string
  viewer_count:         number
  started_at:           string
}

// ─── Index bootstrap — called once at startup ─────────────────────────────────

export async function initSearchIndexes(): Promise<void> {
  const c = client()
  await Promise.all([
    c.index(INDEXES.POSTS).updateSearchableAttributes(['caption', 'creator_username', 'creator_display_name']),
    c.index(INDEXES.CREATORS).updateSearchableAttributes(['username', 'display_name', 'bio']),
    c.index(INDEXES.STREAMS).updateSearchableAttributes(['title', 'creator_username', 'creator_display_name']),
  ])
  await Promise.all([
    c.index(INDEXES.POSTS).updateFilterableAttributes(['creator_id', 'type']),
    c.index(INDEXES.CREATORS).updateFilterableAttributes(['is_live', 'is_verified']),
    c.index(INDEXES.STREAMS).updateFilterableAttributes(['creator_id']),
  ])
  await Promise.all([
    c.index(INDEXES.POSTS).updateSortableAttributes(['view_count', 'like_count', 'published_at']),
    c.index(INDEXES.CREATORS).updateSortableAttributes(['follower_count']),
    c.index(INDEXES.STREAMS).updateSortableAttributes(['viewer_count', 'started_at']),
  ])
}

// ─── Fire-and-forget helpers — never throw, only log ─────────────────────────

function safeIndex(op: () => Promise<unknown>): void {
  op().catch((err: unknown) => {
    console.error('[search] index error:', (err as Error)?.message ?? err)
  })
}

export function upsertPost(doc: PostDoc):   void { safeIndex(() => client().index(INDEXES.POSTS).addDocuments([doc]))    }
export function deletePost(id: string):     void { safeIndex(() => client().index(INDEXES.POSTS).deleteDocument(id))     }
export function upsertCreator(doc: CreatorDoc): void { safeIndex(() => client().index(INDEXES.CREATORS).addDocuments([doc])) }
export function deleteCreator(id: string):  void { safeIndex(() => client().index(INDEXES.CREATORS).deleteDocument(id)) }
export function upsertStream(doc: StreamDoc): void { safeIndex(() => client().index(INDEXES.STREAMS).addDocuments([doc]))  }
export function deleteStream(id: string):   void { safeIndex(() => client().index(INDEXES.STREAMS).deleteDocument(id))  }

// ─── Search — throws on failure so caller can fall back ───────────────────────

export async function searchPosts(q: string, limit: number) {
  return client().index(INDEXES.POSTS).search<PostDoc>(q, {
    limit,
    sort: ['view_count:desc'],
  })
}

export async function searchCreators(q: string, limit: number) {
  return client().index(INDEXES.CREATORS).search<CreatorDoc>(q, {
    limit,
    sort: ['follower_count:desc'],
  })
}

export async function searchStreams(q: string, limit: number) {
  return client().index(INDEXES.STREAMS).search<StreamDoc>(q, {
    limit,
    sort: ['viewer_count:desc'],
  })
}
