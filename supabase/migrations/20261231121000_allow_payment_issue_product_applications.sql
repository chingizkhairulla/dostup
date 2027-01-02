-- Allow sellers to report payment problems for a product application.
ALTER TABLE public.product_applications
  DROP CONSTRAINT IF EXISTS product_applications_status_check;

ALTER TABLE public.product_applications
  ADD CONSTRAINT product_applications_status_check
  CHECK (status IN ('pending', 'allowed', 'closed', 'payment_issue', 'removed', 'left'));
