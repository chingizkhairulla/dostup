ALTER TABLE public.simple_purchases
  DROP CONSTRAINT IF EXISTS simple_purchases_status_check;

ALTER TABLE public.simple_purchases
  ADD CONSTRAINT simple_purchases_status_check
  CHECK (status IN ('pending', 'completed', 'revoked', 'rejected'));

CREATE OR REPLACE FUNCTION public.guard_payment_submission_pending()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_purchase_id uuid;
  parent_status text;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.purchase_id = OLD.purchase_id
     AND NEW.receipt_path IS NOT DISTINCT FROM OLD.receipt_path
     AND NEW.receipt_sha256 IS NOT DISTINCT FROM OLD.receipt_sha256 THEN
    RETURN NEW;
  END IF;

  parent_purchase_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.purchase_id ELSE NEW.purchase_id END;
  SELECT status INTO parent_status
    FROM public.simple_purchases
   WHERE id = parent_purchase_id
   FOR UPDATE;

  IF parent_status IS NULL AND TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF parent_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Payment receipt can only change while purchase is pending';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payment_submission_pending() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_payment_submission_pending() TO service_role;
