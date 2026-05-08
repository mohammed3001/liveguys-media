import { queue }              from './lib/queue'
import { log }                from './lib/logger'
import { metrics, startMetricsServer } from './lib/metrics'
import { supabase }           from './lib/supabase'
import { processJob }         from './worker'

const POLL_MS           = Number(process.env.POLL_INTERVAL_MS     ?? 3000)
const CONCURRENCY       = Number(process.env.WORKER_CONCURRENCY   ?? 2)
const METRICS_MS        = Number(process.env.METRICS_INTERVAL_MS  ?? 60_000)
const NOTIF_POLL_MS     = Number(process.env.NOTIF_POLL_MS        ?? 10_000)
const STORY_EXPIRY_MS   = Number(process.env.STORY_EXPIRY_MS      ?? 5 * 60_000)
const API_URL       = process.env.API_URL ?? 'http://localhost:4800'
const WORKER_SECRET = process.env.WORKER_SECRET ?? ''

const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

let shuttingDown = false

process.on('SIGTERM', () => {
  log.info('received SIGTERM — shutting down after active jobs finish')
  shuttingDown = true
})
process.on('SIGINT', () => {
  log.info('received SIGINT — shutting down')
  shuttingDown = true
})

async function runJob(job: { id: string; media_asset_id: string; attempt: number; max_attempts: number }) {
  log.info({ jobId: job.id, attempt: job.attempt, maxAttempts: job.max_attempts }, 'claimed job')

  try {
    const durationMs = await processJob(job.id, job.media_asset_id)
    await queue.complete(job.id, durationMs)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    log.error({ jobId: job.id, error: message }, 'job failed')

    metrics.fail()
    const requeued = await queue.fail(job.id, message, job.attempt, job.max_attempts)

    if (!requeued) {
      // Final failure — mark asset as failed too
      await supabase
        .from('media_assets')
        .update({
          status:           'failed',
          processing_error: message,
          updated_at:       new Date().toISOString(),
        })
        .eq('id', job.media_asset_id)

      log.warn({ jobId: job.id, assetId: job.media_asset_id }, 'asset marked failed after exhausting retries')
    } else {
      log.info({ jobId: job.id, nextAttempt: job.attempt + 1 }, 'job requeued for retry')
    }
  }
}

async function main() {
  const metricsPort = Number(process.env.METRICS_PORT ?? 9100)
  startMetricsServer(metricsPort)
  log.info({ concurrency: CONCURRENCY, pollMs: POLL_MS, metricsPort }, 'worker starting')

  // Periodic metrics report
  const metricsTimer = setInterval(() => {
    log.info({ metrics: metrics.snapshot() }, 'worker metrics')
  }, METRICS_MS)

  // Notification queue processor — fire every NOTIF_POLL_MS (default 10s)
  const notifTimer = setInterval(async () => {
    if (!WORKER_SECRET) return
    try {
      const res = await fetch(`${API_URL}/api/notifications/process`, {
        method:  'POST',
        headers: { 'x-worker-secret': WORKER_SECRET },
      })
      if (!res.ok) log.warn({ status: res.status }, 'notification process returned non-200')
    } catch (err) {
      log.warn({ error: (err as Error).message }, 'notification process request failed')
    }
  }, NOTIF_POLL_MS)

  // Story expiry job — soft-delete stories past their expires_at
  const storyExpiryTimer = setInterval(async () => {
    try {
      const { error } = await supabase
        .from('stories')
        .update({ deleted_at: new Date().toISOString() })
        .lt('expires_at', new Date().toISOString())
        .is('deleted_at', null)

      if (error) log.warn({ error: error.message }, 'story expiry job failed')
    } catch (err) {
      log.warn({ error: (err as Error).message }, 'story expiry job threw')
    }
  }, STORY_EXPIRY_MS)

  // Active job tracking — each entry is a running Promise
  const activeJobs = new Set<Promise<void>>()

  const startJob = (p: Promise<void>) => {
    activeJobs.add(p)
    p.finally(() => activeJobs.delete(p))
  }

  while (!shuttingDown) {
    // Fill all available concurrency slots in one poll cycle
    while (activeJobs.size < CONCURRENCY && !shuttingDown) {
      const job = await queue.claim()
      if (!job) break   // queue is empty — stop filling, wait for next poll

      startJob(runJob(job))
    }

    await delay(POLL_MS)
  }

  // Wait for in-flight jobs before exiting
  if (activeJobs.size > 0) {
    log.info({ activeJobs: activeJobs.size }, 'waiting for active jobs before shutdown')
    await Promise.allSettled(activeJobs)
  }

  clearInterval(metricsTimer)
  clearInterval(notifTimer)
  clearInterval(storyExpiryTimer)
  log.info({ finalMetrics: metrics.snapshot() }, 'worker shut down cleanly')
  process.exit(0)
}

main().catch(err => {
  log.error(err, 'fatal error in worker main')
  process.exit(1)
})
