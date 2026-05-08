import { supabase }                from './supabase'
import type { IQueue, Job }       from './queue.interface'

class DbQueue implements IQueue {
  async enqueue(assetId: string, maxAttempts = 3): Promise<string> {
    const { data, error } = await supabase
      .from('media_processing_jobs')
      .insert({ media_asset_id: assetId, status: 'queued', max_attempts: maxAttempts })
      .select('id')
      .single()

    if (error || !data) throw new Error(`Failed to enqueue job: ${error?.message}`)
    return data.id
  }

  async claim(): Promise<Job | null> {
    // Grab the oldest queued job
    const { data: jobs } = await supabase
      .from('media_processing_jobs')
      .select('id, media_asset_id, attempt, max_attempts')
      .eq('status', 'queued')
      .order('created_at', { ascending: true })
      .limit(1)

    const job = jobs?.[0]
    if (!job) return null

    // Optimistic lock: update only if still queued (guards against double-claim with concurrent workers)
    const { data } = await supabase
      .from('media_processing_jobs')
      .update({ status: 'processing', started_at: new Date().toISOString() })
      .eq('id', job.id)
      .eq('status', 'queued')
      .select('id')

    return (data?.length ?? 0) === 1 ? job : null
  }

  async complete(jobId: string, durationMs: number): Promise<void> {
    await supabase
      .from('media_processing_jobs')
      .update({
        status:       'completed',
        completed_at: new Date().toISOString(),
        duration_ms:  durationMs,
      })
      .eq('id', jobId)
  }

  async fail(jobId: string, error: string, attempt: number, maxAttempts: number): Promise<boolean> {
    const requeue = attempt < maxAttempts

    await supabase
      .from('media_processing_jobs')
      .update({
        status:       requeue ? 'queued' : 'failed',
        error,
        attempt:      attempt + 1,
        completed_at: requeue ? null : new Date().toISOString(),
      })
      .eq('id', jobId)

    return requeue
  }
}

// Export a singleton — swap this for a Redis/BullMQ implementation when ready
export const queue: IQueue = new DbQueue()
