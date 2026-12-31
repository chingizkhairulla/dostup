ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS pricing_interval text,
  ADD COLUMN IF NOT EXISTS pricing_days integer CHECK (pricing_days > 0);
