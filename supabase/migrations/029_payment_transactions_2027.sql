-- Add 2027 partition for payment_transactions before the current one fills up.
-- This must be created before 2027-01-01 to avoid unpartitioned-table errors.
CREATE TABLE IF NOT EXISTS public.payment_transactions_2027
  PARTITION OF public.payment_transactions
  FOR VALUES FROM ('2027-01-01') TO ('2028-01-01');

-- 2028 added preemptively so the next yearly rotation has a runway.
CREATE TABLE IF NOT EXISTS public.payment_transactions_2028
  PARTITION OF public.payment_transactions
  FOR VALUES FROM ('2028-01-01') TO ('2029-01-01');
