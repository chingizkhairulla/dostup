-- Purchases with a seller-reported payment problem stay in the waitlist until resolved.
ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS payment_problem_at timestamptz,
  ADD COLUMN IF NOT EXISTS buyer_first_name text,
  ADD COLUMN IF NOT EXISTS buyer_last_name text;

UPDATE public.simple_purchases purchase
   SET buyer_first_name = COALESCE(purchase.buyer_first_name, profile.first_name),
       buyer_last_name = COALESCE(purchase.buyer_last_name, profile.last_name)
  FROM public.profiles profile
 WHERE profile.id = purchase.buyer_profile_id
   AND (purchase.buyer_first_name IS NULL OR purchase.buyer_last_name IS NULL);

ALTER TABLE public.product_applications
  DROP CONSTRAINT IF EXISTS product_applications_status_check;

ALTER TABLE public.product_applications
  ADD CONSTRAINT product_applications_status_check
  CHECK (status IN ('pending', 'allowed', 'closed', 'payment_issue', 'removed', 'left'));

CREATE INDEX IF NOT EXISTS product_applications_payment_issue_idx
  ON public.product_applications (product_id, applied_at)
  WHERE status = 'payment_issue';

CREATE OR REPLACE FUNCTION public.guard_payment_submission_pending()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  parent_purchase_id uuid;
  parent_status text;
BEGIN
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

DROP TRIGGER IF EXISTS payment_submission_pending_guard ON public.payment_submissions;
CREATE TRIGGER payment_submission_pending_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.payment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_submission_pending();

CREATE OR REPLACE FUNCTION public.guard_payment_issue_purchase_pending()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  pending_purchase_id uuid;
BEGIN
  IF NEW.status <> 'payment_issue' THEN RETURN NEW; END IF;

  SELECT id INTO pending_purchase_id
    FROM public.simple_purchases
   WHERE product_id = NEW.product_id
     AND buyer_profile_id = NEW.buyer_profile_id
     AND status = 'pending'
   ORDER BY created_at DESC
   LIMIT 1
   FOR UPDATE;

  IF pending_purchase_id IS NULL THEN
    RAISE EXCEPTION 'Payment issue requires an open purchase';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payment_issue_purchase_pending() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_payment_issue_purchase_pending() TO service_role;

DROP TRIGGER IF EXISTS payment_issue_purchase_pending_guard ON public.product_applications;
CREATE TRIGGER payment_issue_purchase_pending_guard
  BEFORE INSERT OR UPDATE OF status ON public.product_applications
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_issue_purchase_pending();
