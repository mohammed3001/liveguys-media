import { serve } from '@hono/node-server'
import { initSentry } from './lib/sentry'
import { initSearchIndexes } from './lib/search'
import app from './app'

initSentry()
initSearchIndexes().catch((err: unknown) => {
  console.error('[search] index init failed (non-fatal):', (err as Error)?.message ?? err)
})

const port = Number(process.env.PORT ?? 4800)
serve({ fetch: app.fetch, port }, () => {
  console.log(`liveguys API running on :${port}`)
})

export default app
