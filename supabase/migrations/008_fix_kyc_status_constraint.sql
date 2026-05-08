-- 008_fix_kyc_status_constraint.sql
-- Expand users.kyc_status to include 'processing' and 'manual_review'
-- which the Didit webhook lifecycle and API routes already use.

-- Drop the old constraint
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_kyc_status_check;

-- Add updated constraint that matches kyc_submissions.status values
ALTER TABLE public.users
  ADD CONSTRAINT users_kyc_status_check
  CHECK (kyc_status IN ('none', 'pending', 'processing', 'manual_review', 'approved', 'rejected', 'expired'));
