import { createServer } from 'node:http'

export function startMetricsServer(port = 9100): void {
  createServer((_req, res) => {
    const snap = metrics.snapshot()
    const body = [
      '# HELP liveguys_worker_jobs_started_total Total jobs started',
      '# TYPE liveguys_worker_jobs_started_total counter',
      `liveguys_worker_jobs_started_total ${snap.started}`,
      '# HELP liveguys_worker_jobs_succeeded_total Total jobs succeeded',
      '# TYPE liveguys_worker_jobs_succeeded_total counter',
      `liveguys_worker_jobs_succeeded_total ${snap.succeeded}`,
      '# HELP liveguys_worker_jobs_failed_total Total jobs failed',
      '# TYPE liveguys_worker_jobs_failed_total counter',
      `liveguys_worker_jobs_failed_total ${snap.failed}`,
      '# HELP liveguys_worker_job_duration_avg_ms Average job duration in ms',
      '# TYPE liveguys_worker_job_duration_avg_ms gauge',
      `liveguys_worker_job_duration_avg_ms ${snap.avgDurationMs}`,
    ].join('\n') + '\n'

    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' })
    res.end(body)
  }).listen(port)
}

export const metrics = {
  jobsStarted:    0,
  jobsSucceeded:  0,
  jobsFailed:     0,
  totalDurationMs: 0,

  start() {
    this.jobsStarted++
    return Date.now()
  },

  succeed(startedAt: number) {
    const ms = Date.now() - startedAt
    this.jobsSucceeded++
    this.totalDurationMs += ms
    return ms
  },

  fail() {
    this.jobsFailed++
  },

  snapshot() {
    const avg = this.jobsSucceeded > 0
      ? Math.round(this.totalDurationMs / this.jobsSucceeded)
      : 0
    return {
      started:       this.jobsStarted,
      succeeded:     this.jobsSucceeded,
      failed:        this.jobsFailed,
      avgDurationMs: avg,
    }
  },
}
