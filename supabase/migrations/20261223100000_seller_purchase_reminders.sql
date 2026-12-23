ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS seller_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_reminders_sent smallint NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_simple_purchases_seller_reminders
  ON public.simple_purchases (seller_notified_at)
  WHERE status = 'pending' AND seller_reminders_sent < 2;

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'ru';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'push_tokens_language_check' AND conrelid = 'public.push_tokens'::regclass
  ) THEN
    ALTER TABLE public.push_tokens
      ADD CONSTRAINT push_tokens_language_check CHECK (language IN ('ru', 'kk', 'en'));
  END IF;
END $$;

SELECT cron.schedule(
  'remind-pending-purchases',
  '*/10 * * * *',
  $$SELECT public.call_edge_function('remind-pending-purchases', '{}'::jsonb)$$
);
