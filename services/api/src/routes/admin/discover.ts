import { Hono }           from 'hono'
import { supabase }       from '../../lib/supabase'
import { authMiddleware } from '../../middleware/auth'
import { requireAdmin }   from '../../middleware/guards'
import { audit }          from '../../lib/audit.service'
import { deleteCached }   from '../../lib/cache'

export const adminDiscoverRouter = new Hono()

adminDiscoverRouter.use('*', authMiddleware, requireAdmin)

const CACHE_PATTERN = 'discover:*'

// ─── GET /api/admin/discover/creators ────────────────────────────────────────
// Returns all creators with is_featured status, featured ones first.

adminDiscoverRouter.get('/creators', async (c) => {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, username, display_name, avatar_url, is_verified, follower_count, is_featured')
    .eq('is_creator', true)
    .order('is_featured', { ascending: false })
    .order('follower_count', { ascending: false })
    .limit(100)

  if (error) return c.json({ error: { code: 'FETCH_FAILED', message: error.message } }, 500)
  return c.json({ data: data ?? [] })
})

// ─── PATCH /api/admin/discover/creators/:id ───────────────────────────────────
// Toggle is_featured on a creator profile.

adminDiscoverRouter.patch('/creators/:id', async (c) => {
  const userId  = c.req.param('id')
  const adminId = c.get('userId')
  const body    = await c.req.json<{ is_featured: boolean }>()

  if (typeof body.is_featured !== 'boolean') {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'is_featured must be boolean' } }, 400)
  }

  const { error } = await supabase
    .from('profiles')
    .update({ is_featured: body.is_featured })
    .eq('user_id', userId)

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit({
    action:     body.is_featured ? 'creator.featured' : 'creator.unfeatured',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'profile',
    targetId:   userId,
    after:      { is_featured: body.is_featured },
  })

  await deleteCached(CACHE_PATTERN)
  return c.json({ data: { success: true, is_featured: body.is_featured } })
})

// ─── GET /api/admin/discover/posts ───────────────────────────────────────────
// Returns top posts by engagement_score with is_featured status.

adminDiscoverRouter.get('/posts', async (c) => {
  const { data, error } = await supabase
    .from('posts')
    .select('id, type, caption, thumbnail_url, view_count, like_count, engagement_score, is_featured, moderation_status, created_at, profiles:creator_id(username, display_name)')
    .eq('moderation_status', 'approved')
    .is('deleted_at', null)
    .order('is_featured', { ascending: false })
    .order('engagement_score', { ascending: false })
    .limit(100)

  if (error) return c.json({ error: { code: 'FETCH_FAILED', message: error.message } }, 500)
  return c.json({ data: data ?? [] })
})

// ─── PATCH /api/admin/discover/posts/:id ─────────────────────────────────────
// Toggle is_featured on a post.

adminDiscoverRouter.patch('/posts/:id', async (c) => {
  const postId  = c.req.param('id')
  const adminId = c.get('userId')
  const body    = await c.req.json<{ is_featured: boolean }>()

  if (typeof body.is_featured !== 'boolean') {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'is_featured must be boolean' } }, 400)
  }

  const { error } = await supabase
    .from('posts')
    .update({ is_featured: body.is_featured })
    .eq('id', postId)

  if (error) return c.json({ error: { code: 'UPDATE_FAILED', message: error.message } }, 500)

  await audit({
    action:     body.is_featured ? 'post.featured' : 'post.unfeatured',
    actorType:  'admin',
    actorId:    adminId,
    targetType: 'post',
    targetId:   postId,
    after:      { is_featured: body.is_featured },
  })

  await deleteCached(CACHE_PATTERN)
  return c.json({ data: { success: true, is_featured: body.is_featured } })
})
