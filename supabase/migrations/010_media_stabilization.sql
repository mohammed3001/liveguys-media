-- Migration 010: Media system stabilization
-- Adds multipart upload support, job duration tracking, and a partial index for queue efficiency.

-- Multipart upload tracking on media_assets
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS s3_upload_id TEXT,       -- S3 multipart UploadId
  ADD COLUMN IF NOT EXISTS is_multipart BOOLEAN NOT NULL DEFAULT false;

-- Job duration tracking
ALTER TABLE media_processing_jobs
  ADD COLUMN IF NOT EXISTS duration_ms INT;

-- Partial index speeds up the worker's "claim next queued job" query dramatically
-- because it only indexes rows with status='queued', which is a small fraction of total rows
CREATE INDEX IF NOT EXISTS idx_mpj_queued_created
  ON media_processing_jobs (created_at ASC)
  WHERE status = 'queued';
