import { createClient } from '@supabase/supabase-js'

const url        = process.env.SUPABASE_URL             ?? 'http://127.0.0.1:54321'
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'placeholder-service-key'

if (serviceKey === 'placeholder-service-key') {
  console.warn('[worker] SUPABASE_SERVICE_ROLE_KEY not set — DB updates will fail')
}

export const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false },
})
