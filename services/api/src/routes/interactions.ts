import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import { rateLimit }      from '../lib/rate-limit'
import { supabase }   from '../lib/supabase'

export const interactionsRouter = new Hono()

// Generous limit: 120 likes/saves/shares per minute covers fast scrolling
const reactionLimit = rateLimit({ limit: 120, windowMs: 60_000, keyPrefix: 'rl:reaction' })
// Comments are more expensive — 20 per minute
const commentLimit  = rateLimit({ limit: 20,  windowMs: 60_000, keyPrefix: 'rl:comment' })

// POST /api/interactions/like/:postId  — toggles like
interactionsRouter.post('/like/:postId', authMiddleware, reactionLimit, async (c) => {
  const userId = c.get('userId')
  const postId = c.req.param('postId')

  const { data: existing } = await supabase
    .from('reactions')
    .select('user_id')
    .eq('user_id', userId)
    .eq('post_id', postId)
    .eq('type', 'like')
    .maybeSingle()

  if (existing) {
    await supabase.from('reactions').delete()
      .eq('user_id', userId).eq('post_id', postId).eq('type', 'like')
    const { data: post } = await supabase.from('posts').select('like_count').eq('id', postId).single()
    return c.json({ data: { liked: false, like_count: post?.like_count ?? 0 } })
  }

  await supabase.from('reactions').insert({ user_id: userId, post_id: postId, type: 'like' })
  const { data: post } = await supabase.from('posts').select('like_count').eq('id', postId).single()
  return c.json({ data: { liked: true, like_count: post?.like_count ?? 0 } })
})

// POST /api/interactions/save/:postId  — toggles save
interactionsRouter.post('/save/:postId', authMiddleware, reactionLimit, async (c) => {
  const userId = c.get('userId')
  const postId = c.req.param('postId')

  const { data: existing } = await supabase
    .from('reactions')
    .select('user_id')
    .eq('user_id', userId)
    .eq('post_id', postId)
    .eq('type', 'save')
    .maybeSingle()

  if (existing) {
    await supabase.from('reactions').delete()
      .eq('user_id', userId).eq('post_id', postId).eq('type', 'save')
    const { data: post } = await supabase.from('posts').select('save_count').eq('id', postId).single()
    return c.json({ data: { saved: false, save_count: post?.save_count ?? 0 } })
  }

  await supabase.from('reactions').insert({ user_id: userId, post_id: postId, type: 'save' })
  const { data: post } = await supabase.from('posts').select('save_count').eq('id', postId).single()
  return c.json({ data: { saved: true, save_count: post?.save_count ?? 0 } })
})

// POST /api/interactions/share/:postId
interactionsRouter.post('/share/:postId', authMiddleware, reactionLimit, zValidator('json', z.object({ platform: z.string().optional() })), async (c) => {
  const userId   = c.get('userId')
  const postId   = c.req.param('postId')
  const { platform } = c.req.valid('json')

  await supabase.from('shares').insert({ user_id: userId, post_id: postId, platform: platform ?? null })
  return c.json({ data: { shared: true } })
})

// POST /api/interactions/comment/:postId
interactionsRouter.post('/comment/:postId', authMiddleware, commentLimit, zValidator('json', z.object({
  body:     z.string().min(1).max(1000),
  parentId: z.string().uuid().optional(),
})), async (c) => {
  const userId   = c.get('userId')
  const postId   = c.req.param('postId')
  const { body, parentId } = c.req.valid('json')

  const { data: comment, error } = await supabase
    .from('comments')
    .insert({ post_id: postId, user_id: userId, body, parent_id: parentId ?? null })
    .select('id, body, parent_id, created_at, user_id')
    .single()

  if (error) return c.json({ error: { code: 'COMMENT_FAILED', message: error.message } }, 500)

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username, avatar_url')
    .eq('user_id', userId)
    .single()

  return c.json({ data: { ...comment, profiles: profile ?? null } }, 201)
})

// GET /api/interactions/comments/:postId
interactionsRouter.get('/comments/:postId', async (c) => {
  const postId = c.req.param('postId')
  const cursor = c.req.query('cursor') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 30), 100)

  let query = supabase
    .from('comments')
    .select('id, body, parent_id, is_pinned, like_count, created_at, user_id')
    .eq('post_id', postId)
    .is('deleted_at', null)
    .is('parent_id', null)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (cursor) query = query.lt('created_at', cursor)

  const { data, error } = await query
  if (error) return c.json({ error: { code: 'COMMENTS_FAILED', message: error.message } }, 500)

  const rows = data ?? []
  const userIds = [...new Set(rows.map(r => r.user_id))]
  const { data: profs } = userIds.length > 0
    ? await supabase.from('profiles').select('user_id, display_name, username, avatar_url').in('user_id', userIds)
    : { data: [] }
  const profMap: Record<string, unknown> = {}
  for (const p of profs ?? []) profMap[p.user_id] = p

  return c.json({
    data: {
      items:      rows.map(r => ({ ...r, profiles: profMap[r.user_id] ?? null })),
      nextCursor: rows.length === limit ? rows[rows.length - 1].created_at : null,
    },
  })
})
