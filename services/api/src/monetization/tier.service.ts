import { supabase } from '../lib/supabase'

export interface Tier {
  id:           string
  creatorId:    string
  slug:         string
  label:        string
  priceCredits: number
  benefits:     string[]
  isActive:     boolean
  sortOrder:    number
}

function mapRow(r: Record<string, unknown>): Tier {
  return {
    id:           r.id           as string,
    creatorId:    r.creator_id   as string,
    slug:         r.slug         as string,
    label:        r.label        as string,
    priceCredits: r.price_credits as number,
    benefits:     (r.benefits    as string[]) ?? [],
    isActive:     r.is_active    as boolean,
    sortOrder:    r.sort_order   as number,
  }
}

export async function listTiers(creatorId: string): Promise<Tier[]> {
  const { data, error } = await supabase
    .from('creator_subscription_tiers')
    .select('*')
    .eq('creator_id', creatorId)
    .eq('is_active', true)
    .order('sort_order')

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  return (data ?? []).map(r => mapRow(r as Record<string, unknown>))
}

export async function createTier(params: {
  creatorId:    string
  slug:         string
  label:        string
  priceCredits: number
  benefits?:    string[]
  sortOrder?:   number
}): Promise<Tier> {
  const { data, error } = await supabase
    .from('creator_subscription_tiers')
    .insert({
      creator_id:    params.creatorId,
      slug:          params.slug,
      label:         params.label,
      price_credits: params.priceCredits,
      benefits:      params.benefits ?? [],
      sort_order:    params.sortOrder ?? 0,
    })
    .select('*')
    .single()

  if (error) {
    if (error.code === '23505') throw Object.assign(new Error(`Slug '${params.slug}' already exists`), { status: 409, code: 'SLUG_CONFLICT' })
    throw Object.assign(new Error(error.message), { status: 500 })
  }
  return mapRow(data as Record<string, unknown>)
}

export async function updateTier(
  tierId:    string,
  creatorId: string,
  patch: Partial<{ label: string; priceCredits: number; benefits: string[]; sortOrder: number; isActive: boolean }>
): Promise<Tier> {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.label        !== undefined) update.label         = patch.label
  if (patch.priceCredits !== undefined) update.price_credits = patch.priceCredits
  if (patch.benefits     !== undefined) update.benefits      = patch.benefits
  if (patch.sortOrder    !== undefined) update.sort_order    = patch.sortOrder
  if (patch.isActive     !== undefined) update.is_active     = patch.isActive

  const { data, error } = await supabase
    .from('creator_subscription_tiers')
    .update(update)
    .eq('id', tierId)
    .eq('creator_id', creatorId)
    .select('*')
    .single()

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  if (!data) throw Object.assign(new Error('Tier not found'), { status: 404 })
  return mapRow(data as Record<string, unknown>)
}

export async function deactivateTier(tierId: string, creatorId: string): Promise<void> {
  const { data, error } = await supabase
    .from('creator_subscription_tiers')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', tierId)
    .eq('creator_id', creatorId)
    .select('id')
    .single()

  if (error) throw Object.assign(new Error(error.message), { status: 500 })
  if (!data) throw Object.assign(new Error('Tier not found'), { status: 404 })
}
