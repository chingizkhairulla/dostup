BEGIN;

-- Reviews are written through the authorized manage-reviews Edge Function and
-- read publicly through product_reviews_public, never directly from this table.
REVOKE ALL ON TABLE public.product_reviews FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.product_reviews TO service_role;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

COMMIT;
