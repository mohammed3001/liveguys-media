export interface Job {
  id:             string
  media_asset_id: string
  attempt:        number
  max_attempts:   number
}

/**
 * Abstraction over the job queue.
 * Current implementation: DB-backed (Supabase).
 * Future swap: Redis/BullMQ — implement this interface, swap the export in queue.ts.
 */
export interface IQueue {
  /** Insert a new job for the given asset. Returns the job ID. */
  enqueue(assetId: string, maxAttempts?: number): Promise<string>

  /** Atomically claim one queued job. Returns null if queue is empty. */
  claim(): Promise<Job | null>

  /** Mark a job as successfully completed. */
  complete(jobId: string, durationMs: number): Promise<void>

  /**
   * Mark a job as failed.
   * Returns true if the job was requeued for a retry,
   * false if max attempts were exhausted.
   */
  fail(jobId: string, error: string, attempt: number, maxAttempts: number): Promise<boolean>
}
