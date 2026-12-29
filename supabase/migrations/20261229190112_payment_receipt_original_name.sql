ALTER TABLE public.payment_submissions
  ADD COLUMN IF NOT EXISTS receipt_name text;
