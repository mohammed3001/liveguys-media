import { Hono } from 'hono'
import { supabase } from '../lib/supabase'
import { redis } from '../lib/redis'

export const healthRouter = new Hono()

healthRouter.get('/', async (c) => {
  const checks: Record<string, boolean> = {}

  // Supabase
  try {
    const { error } = await supabase.from('users').select('id').limit(1)
    checks['supabase'] = !error
  } catch {
    checks['supabase'] = false
  }

  // Redis
  try {
    await redis.ping()
    checks['redis'] = true
  } catch {
    checks['redis'] = false
  }

  const allHealthy = Object.values(checks).every(Boolean)

  return c.json(
    { status: allHealthy ? 'healthy' : 'degraded', checks },
    allHealthy ? 200 : 503
  )
})

// GET /health/ready — deep readiness check (used by k8s readiness probe)
healthRouter.get('/ready', async (c) => {
  const checks: Record<string, string> = {}
  let ready = true

  try {
    const { error } = await supabase.from('users').select('id').limit(1)
    checks['db'] = error ? `error: ${error.message}` : 'ok'
    if (error) ready = false
  } catch (err) {
    checks['db'] = `unreachable: ${err instanceof Error ? err.message : String(err)}`
    ready = false
  }

  try {
    await redis.ping()
    checks['redis'] = 'ok'
  } catch (err) {
    checks['redis'] = `unreachable: ${err instanceof Error ? err.message : String(err)}`
    ready = false
  }

  return c.json(
    { status: ready ? 'ready' : 'not_ready', checks },
    ready ? 200 : 503
  )
})
