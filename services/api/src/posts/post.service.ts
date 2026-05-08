import { supabase }                from '../lib/supabase'
import { audit }                   from '../lib/audit.service'
import { cdnUrl }                  from '../lib/storage'
import { checkSubscriptionAccess } from '../monetization/subscription.service'
import { checkPpvAccess }          from '../monetization/ppv.service'
import { upsertPost, deletePost }  from '../lib/search'

export type PostVisibility = 'public' | 'subscribers' | 'ppv'

export async function createPost(params: {
  creatorId:   string
  assetId:     string
  type:        'video' | 'image' | 'text'
  caption?:    string
  hashtags?:   string[]
  visibility:  PostVisibility
  price?:      number
}) {
  const { creatorId, assetId, type, caption, hashtags, visibility, price } = params

  // Verify asset belongs to creator and is ready
  const { data: asset } = await supabase
    .from('media_assets')
    .select('id, status, moderation_status, hls_master, thumbnail_url, original_key')
    .eq('id', assetId)
    .eq('user_id', creatorId)
    .single()

  if (!asset) {
    throw Object.assign(new Error('Media asset not found'), { status: 404 })
  }
  if (asset.status !== 'ready') {
    throw Object.assign(new Error(`Asset not ready (status: ${asset.status})`), { status: 422 })
  }
  if (visibility === 'ppv' && (!price || price <= 0)) {
    throw Object.assign(new Error('PPV posts require a price > 0'), { status: 422 })
  }

  const now = new Date().toISOString()

  const { data: post, error } = await supabase
    .from('posts')
    .insert({
      creator_id:        creatorId,
      media_asset_id:    assetId,
      type,
      caption:           caption ?? null,
      hashtags:          hashtags ?? [],
      visibility,
      price:             price ?? null,
      hls_url:           asset.hls_master ?? (asset.original_key ? cdnUrl(asset.original_key) : null),
      thumbnail_url:     asset.thumbnail_url ?? null,
      moderation_status: asset.moderation_status === 'approved' ? 'approved' : 'pending',
      published_at:      now,
      created_at:        now,
    })
    .select('id, created_at, moderation_status')
    .single()

  if (error || !post) throw new Error(`Failed to create post: ${error?.message}`)

  await audit({
    action:    'post.created',
    actorType: 'user',
    actorId:   creatorId,
    targetType: 'post',
    targetId:  post.id,
    after:     { type, visibility, assetId },
  })

  // Index only public+approved posts — fire-and-forget
  if (visibility === 'public' && post.moderation_status === 'approved') {
    const { data: profile } = await supabase
      .from('profiles')
      .select('username, display_name')
      .eq('user_id', creatorId)
      .single()

    upsertPost({
      id:                   post.id,
      type,
      caption:              caption ?? '',
      thumbnail_url:        asset.thumbnail_url ?? null,
      creator_id:           creatorId,
      creator_username:     profile?.username     ?? '',
      creator_display_name: profile?.display_name ?? '',
      view_count:           0,
      like_count:           0,
      published_at:         now,
    })
  }

  return post
}

export async function getProfilePosts(params: {
  creatorId: string
  viewerId?: string
  limit?:    number
  cursor?:   string
}) {
  const { creatorId, viewerId, limit = 20, cursor } = params

  let query = supabase
    .from('posts')
    .select(`
      id, type, visibility, caption, hashtags, hls_url, thumbnail_url,
      like_count, comment_count, save_count, share_count, view_count,
      engagement_score, published_at, created_at,
      profiles:creator_id ( display_name, username, avatar_url )
    `)
    .eq('creator_id', creatorId)
    .is('deleted_at', null)
    .eq('moderation_status', 'approved')
    .order('published_at', { ascending: false })
    .limit(limit)

  if (viewerId !== creatorId) {
    query = query.eq('visibility', 'public')
  }

  if (cursor) {
    query = query.lt('published_at', cursor)
  }

  const { data, error } = await query
  if (error) throw new Error(error.message)

  return {
    items:      data ?? [],
    nextCursor: data && data.length === limit ? data[data.length - 1].published_at : null,
  }
}

export async function getPost(postId: string, viewerId?: string) {
  const { data: post } = await supabase
    .from('posts')
    .select(`
      id, type, visibility, caption, hashtags, hls_url, thumbnail_url,
      like_count, comment_count, save_count, share_count, view_count,
      engagement_score, published_at, created_at, creator_id,
      profiles:creator_id ( display_name, username, avatar_url, is_verified )
    `)
    .eq('id', postId)
    .is('deleted_at', null)
    .single()

  if (!post) throw Object.assign(new Error('Post not found'), { status: 404 })

  if (post.visibility !== 'public' && viewerId !== post.creator_id) {
    if (!viewerId) {
      throw Object.assign(new Error('Authentication required'), { status: 401 })
    }
    if (post.visibility === 'subscribers') {
      const hasAccess = await checkSubscriptionAccess(viewerId, post.creator_id as string)
      if (!hasAccess) {
        throw Object.assign(new Error('Subscription required'), { status: 403, code: 'SUBSCRIPTION_REQUIRED' })
      }
    } else if (post.visibility === 'ppv') {
      const hasPurchased = await checkPpvAccess(viewerId, 'post', postId)
      if (!hasPurchased) {
        throw Object.assign(new Error('Purchase required to view this content'), { status: 403, code: 'PPV_REQUIRED' })
      }
    }
  }

  let isLiked = false
  let isSaved = false

  if (viewerId) {
    const { data: reactions } = await supabase
      .from('reactions')
      .select('type')
      .eq('post_id', postId)
      .eq('user_id', viewerId)

    isLiked = reactions?.some(r => r.type === 'like') ?? false
    isSaved = reactions?.some(r => r.type === 'save') ?? false

    // Atomic increment — single UPDATE statement, no read-then-write race
    supabase.rpc('increment_view_count', { p_post_id: postId }).then(() => { /* fire and forget */ })
  }

  return { ...post, isLiked, isSaved }
}
