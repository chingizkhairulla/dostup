-- Seller profile cover: a wide picture on the storefront and above the purchase card.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cover_url text;

COMMENT ON COLUMN public.profiles.cover_url IS
  'Public link to the seller cover (4:1), stored in S3 under product-media/profile-<id>/.';

-- The return type changes, so the function is dropped and created again with its grants.
DROP FUNCTION IF EXISTS public.get_seller_storefront(text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.get_seller_storefront(
  p_handle text,
  p_category_slug text DEFAULT NULL,
  p_subcategory_slug text DEFAULT NULL,
  p_lesson_format text DEFAULT NULL,
  p_billing_period text DEFAULT NULL
)
RETURNS TABLE (
  handle text,
  display_name text,
  avatar_url text,
  cover_url text,
  type text,
  bio text,
  created_at timestamptz,
  avg_rating numeric,
  review_count int,
  sales_count int,
  products jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  h text := lower(btrim(coalesce(p_handle, '')));
  cat_slug text := nullif(btrim(coalesce(p_category_slug, '')), '');
  sub_slug text := nullif(btrim(coalesce(p_subcategory_slug, '')), '');
  lesson_fmt text := CASE
    WHEN p_lesson_format IN ('individual', 'group') THEN p_lesson_format
    ELSE NULL
  END;
  billing text := CASE
    WHEN p_billing_period IN ('month', 'quarter', 'year') THEN p_billing_period
    ELSE NULL
  END;
BEGIN
  IF h = '' OR public.is_reserved_handle(h) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pr.handle,
    pr.display_name,
    pr.avatar_url,
    pr.cover_url,
    pr.type,
    pr.bio,
    pr.created_at,
    -- Average over every individual review of every product this seller owns,
    -- never an average of per-product averages.
    coalesce(round(rat.avg_rating, 2), 0)::numeric(3,2) AS avg_rating,
    coalesce(rat.review_count, 0)::int AS review_count,
    coalesce(sal.sales_count, 0)::int AS sales_count,
    coalesce((
      SELECT jsonb_agg(to_jsonb(pp) ORDER BY pp.created_at DESC, pp.id)
      FROM public.public_products pp
      WHERE pp.seller_handle = pr.handle
        AND (cat_slug IS NULL OR pp.category_slug = cat_slug)
        AND (sub_slug IS NULL OR pp.subcategory_slug = sub_slug)
        AND (lesson_fmt IS NULL OR pp.lesson_format = lesson_fmt)
        AND (billing IS NULL OR pp.billing_period = billing)
    ), '[]'::jsonb) AS products
  FROM public.profiles pr
  LEFT JOIN LATERAL (
    SELECT
      avg(rv.rating)::numeric AS avg_rating,
      count(*)::int AS review_count
    FROM public.product_reviews rv
    JOIN public.products p ON p.id = rv.product_id
    JOIN public.creator_accounts ca ON ca.id = p.creator_account_id
    WHERE ca.profile_id = pr.id
  ) rat ON true
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS sales_count
    FROM public.simple_purchases pu
    JOIN public.products p ON p.id = pu.product_id
    JOIN public.creator_accounts ca ON ca.id = p.creator_account_id
    WHERE ca.profile_id = pr.id
      AND pu.status = 'completed'
  ) sal ON true
  WHERE pr.handle = h
    AND pr.type IN ('creator', 'school');
END;
$$;

REVOKE ALL ON FUNCTION public.get_seller_storefront(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_seller_storefront(text, text, text, text, text)
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.get_seller_storefront(text, text, text, text, text) IS
  'Public seller storefront: profile basics, lifetime rating/review/sales metrics and the publicly listed products, in one query. Exposes no private contact or payment data.';
