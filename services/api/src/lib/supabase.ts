import { createClient } from '@supabase/supabase-js'

// API service: use SUPABASE_URL (not NEXT_PUBLIC_*) since this runs server-side only
const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false },
})
