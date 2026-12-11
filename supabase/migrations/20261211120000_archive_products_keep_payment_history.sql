ALTER TABLE public.products
  ADD COLUMN archived_at timestamptz,
  ADD CONSTRAINT products_archived_unavailable_check CHECK (
    archived_at IS NULL OR (NOT is_active AND NOT is_published AND sales_closed)
  );

CREATE FUNCTION public.archive_product(p_product_id uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  archived timestamptz;
BEGIN
  SELECT archived_at INTO archived
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF archived IS NOT NULL THEN RETURN 'archived'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.product_id = p_product_id
      AND s.status IN ('active', 'cancelled')
      AND s.current_period_end > now()
  ) OR EXISTS (
    SELECT 1 FROM public.simple_purchases p
    WHERE p.product_id = p_product_id
      AND p.status = 'completed'
      AND coalesce(p.buyer_profile_id, p.simple_user_id) IS NOT NULL
      AND CASE WHEN p.is_trial IS TRUE THEN
        p.trial_ends_at IS NULL OR p.trial_ends_at > now()
      ELSE
        (p.access_expires_at IS NULL OR p.access_expires_at > now())
        AND NOT EXISTS (
          SELECT 1 FROM public.subscriptions s
          WHERE s.product_id = p_product_id AND s.buyer_profile_id = p.buyer_profile_id
        )
      END
  ) THEN
    RETURN 'active_buyers';
  END IF;

  -- Keep the product ID and title for purchases, receipts and subscription history.
  UPDATE public.products
  SET archived_at = now(), is_active = false, is_published = false, sales_closed = true
  WHERE id = p_product_id;

  UPDATE public.direct_threads SET origin_product_id = NULL WHERE origin_product_id = p_product_id;
  DELETE FROM public.materials WHERE product_id = p_product_id;
  DELETE FROM public.schedules WHERE product_id = p_product_id;
  DELETE FROM public.announcements WHERE product_id = p_product_id;
  DELETE FROM public.product_reviews WHERE product_id = p_product_id;

  RETURN 'archived';
END;
$$;

REVOKE ALL ON FUNCTION public.archive_product(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_product(uuid) TO service_role;

-- Lock the same product row before granting access, so a concurrent payment cannot reopen it.
CREATE FUNCTION public.require_product_open_for_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  archived timestamptz;
BEGIN
  SELECT archived_at INTO archived FROM public.products WHERE id = NEW.product_id FOR SHARE;
  IF archived IS NOT NULL THEN
    RAISE EXCEPTION 'Product is archived' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.require_product_open_for_access() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER purchases_require_unarchived_product_on_insert
  BEFORE INSERT ON public.simple_purchases FOR EACH ROW
  EXECUTE FUNCTION public.require_product_open_for_access();

CREATE TRIGGER purchases_require_unarchived_product_on_grant
  BEFORE UPDATE OF product_id, status, is_trial, trial_ends_at, access_expires_at ON public.simple_purchases
  FOR EACH ROW WHEN (
    NEW.status = 'completed' AND CASE WHEN NEW.is_trial IS TRUE THEN
      NEW.trial_ends_at IS NULL OR NEW.trial_ends_at > now()
    ELSE
      NEW.access_expires_at IS NULL OR NEW.access_expires_at > now()
    END
  ) EXECUTE FUNCTION public.require_product_open_for_access();

CREATE TRIGGER subscriptions_require_unarchived_product_on_grant
  BEFORE INSERT OR UPDATE OF product_id, status, current_period_end ON public.subscriptions
  FOR EACH ROW WHEN (NEW.status IN ('active', 'cancelled') AND NEW.current_period_end > now())
  EXECUTE FUNCTION public.require_product_open_for_access();
