-- Агрегация до передачи в API, чтобы лимит выдачи строк не обрезал продажи.
CREATE OR REPLACE FUNCTION public.moderator_seller_stats() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH sales AS (
    SELECT c.id AS seller, c.account_type, p.id AS product, b.amount,
      coalesce(b.buyer_profile_id, b.simple_user_id) AS buyer
    FROM public.creator_accounts c
    JOIN public.products p ON p.creator_account_id = c.id
      OR (p.creator_account_id IS NULL AND p.creator_id = c.login)
    LEFT JOIN public.simple_purchases b ON b.product_id = p.id AND b.status = 'completed'
  ), sellers AS (
    SELECT c.id, c.login, c.display_name, c.account_type, c.is_blocked, c.created_at,
      count(DISTINCT sales.product) AS products_count,
      count(DISTINCT sales.buyer) AS students_count, coalesce(sum(sales.amount),0) AS revenue
    FROM public.creator_accounts c LEFT JOIN sales ON sales.seller = c.id GROUP BY c.id
  )
  SELECT jsonb_build_object(
    'creators', coalesce((SELECT jsonb_agg(s ORDER BY s.created_at DESC) FROM sellers s), '[]'::jsonb),
    'totals', jsonb_build_object(
      'pending_topics', (SELECT count(*) FROM public.topics WHERE status = 'pending'),
      'students', count(DISTINCT buyer),
      'course_creators', jsonb_build_object(
        'students', count(DISTINCT buyer) FILTER (WHERE account_type IN ('course_creator','creator'))
      )
    )
  ) FROM sales;
$$;

-- Для модератора доступны и приостановленные продукты. Платёжные реквизиты не выдаются.
CREATE OR REPLACE FUNCTION public.moderator_storefront(p_seller uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'handle', coalesce(pr.handle, ca.login), 'display_name', coalesce(pr.display_name, ca.display_name),
    'avatar_url', pr.avatar_url, 'type', coalesce(pr.type, CASE WHEN ca.account_type = 'online_school' THEN 'school' ELSE 'creator' END),
    'review_count', seller_reviews.review_count, 'avg_rating', seller_reviews.avg_rating,
    'bio', pr.bio, 'products', coalesce((
      SELECT jsonb_agg(to_jsonb(cards) ORDER BY cards.created_at DESC, cards.id) FROM (
        SELECT p.id, p.title, p.slug, p.price, p.headline, p.image_url, p.video_url, p.media,
          p.has_schedule, p.created_at, p.category_id, p.subcategory_id, p.lesson_format,
          p.event_starts_at, p.capacity, p.billing_period, p.has_free_trial,
          c.slug AS category_slug, c.emoji AS category_emoji, c.name_ru AS category_name_ru,
          c.name_kk AS category_name_kk, sc.slug AS subcategory_slug,
          sc.name_ru AS subcategory_name_ru, sc.name_kk AS subcategory_name_kk,
          pr.handle AS seller_handle, coalesce(pr.display_name, ca.display_name) AS seller_display_name,
          pr.avatar_url AS seller_avatar_url, pr.type AS seller_type,
          ratings.review_count, ratings.avg_rating
        FROM public.products p
        LEFT JOIN public.categories c ON c.id = p.category_id
        LEFT JOIN public.subcategories sc ON sc.id = p.subcategory_id
        LEFT JOIN LATERAL (
          SELECT count(*) AS review_count, avg(rv.rating) AS avg_rating
          FROM public.product_reviews rv WHERE rv.product_id = p.id
        ) ratings ON true
        WHERE p.creator_account_id = ca.id
      ) cards
    ), '[]'::jsonb)
  )
  FROM public.creator_accounts ca LEFT JOIN public.profiles pr ON pr.id = ca.profile_id
  LEFT JOIN LATERAL (
    SELECT count(*) AS review_count, coalesce(avg(rv.rating), 0) AS avg_rating
    FROM public.product_reviews rv JOIN public.products p ON p.id = rv.product_id
    WHERE p.creator_account_id = ca.id
  ) seller_reviews ON true
  WHERE ca.id = p_seller;
$$;

REVOKE ALL ON FUNCTION public.moderator_seller_stats(), public.moderator_storefront(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderator_seller_stats(), public.moderator_storefront(uuid)
  TO service_role;
NOTIFY pgrst, 'reload schema';
