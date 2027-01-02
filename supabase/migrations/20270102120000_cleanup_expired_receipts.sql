CREATE OR REPLACE FUNCTION public.expired_payment_receipts()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.name
  FROM storage.objects o
  WHERE o.bucket_id = 'payment-receipts'
    AND o.created_at < now() - interval '12 months'
  ORDER BY o.created_at
  LIMIT 1000;
$$;

REVOKE ALL ON FUNCTION public.expired_payment_receipts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expired_payment_receipts() TO service_role;

SELECT cron.schedule(
  'cleanup-expired-receipts',
  '0 4 * * *',
  $$SELECT public.call_edge_function('cleanup-expired-receipts', '{}'::jsonb)$$
);

DROP FUNCTION IF EXISTS public.cleanup_expired_payment_receipts();
