-- The product editor also sells subscriptions for 7 days, 14 days and a custom number of days.
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_billing_period_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_billing_period_check
  CHECK (billing_period IN ('month', 'quarter', 'year', '7d', '14d', 'custom'));
