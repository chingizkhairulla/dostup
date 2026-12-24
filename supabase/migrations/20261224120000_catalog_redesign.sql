BEGIN;

ALTER TABLE public.subcategories
  ADD COLUMN IF NOT EXISTS emoji text NOT NULL DEFAULT '';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_format text NOT NULL DEFAULT 'online';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_product_format_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_product_format_check
      CHECK (product_format IN ('online', 'offline'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS products_product_format_idx
  ON public.products (product_format);

ALTER TABLE public.products
  ALTER COLUMN subcategory_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.validate_product_taxonomy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  cat_slug text;
BEGIN
  IF NEW.category_id IS NULL THEN
    RAISE EXCEPTION 'category_id is required';
  END IF;

  SELECT c.slug
  INTO cat_slug
  FROM public.categories c
  WHERE c.id = NEW.category_id;

  IF cat_slug IS NULL THEN
    RAISE EXCEPTION 'invalid category_id';
  END IF;

  IF NEW.subcategory_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.subcategories sc
    WHERE sc.id = NEW.subcategory_id
      AND sc.category_id = NEW.category_id
  ) THEN
    RAISE EXCEPTION 'subcategory does not belong to category';
  END IF;

  IF NEW.product_format IS NULL THEN
    NEW.product_format := 'online';
  ELSIF NEW.product_format NOT IN ('online', 'offline') THEN
    RAISE EXCEPTION 'invalid product_format';
  END IF;

  IF cat_slug IN ('lessons', 'online-lessons') AND NEW.lesson_format IS NULL THEN
    IF NEW.subcategory_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.subcategories sc
      WHERE sc.id = NEW.subcategory_id AND sc.slug = 'group'
    ) THEN
      NEW.lesson_format := 'group';
    ELSE
      NEW.lesson_format := 'individual';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_validate_taxonomy ON public.products;
CREATE TRIGGER products_validate_taxonomy
  BEFORE INSERT OR UPDATE OF category_id, subcategory_id, lesson_format, product_format, event_starts_at, capacity, billing_period
  ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_product_taxonomy();

CREATE TEMP TABLE _old_product_taxonomy ON COMMIT DROP AS
SELECT
  p.id AS product_id,
  c.slug AS old_cat_slug,
  sc.slug AS old_sub_slug,
  p.lesson_format AS old_lesson_format
FROM public.products p
LEFT JOIN public.categories c ON c.id = p.category_id
LEFT JOIN public.subcategories sc ON sc.id = p.subcategory_id;

CREATE TEMP TABLE _old_topic_taxonomy ON COMMIT DROP AS
SELECT
  t.id AS topic_id,
  c.slug AS old_cat_slug
FROM public.topics t
LEFT JOIN public.categories c ON c.id = t.category_id;

UPDATE public.products p
SET product_format = CASE
  WHEN o.old_sub_slug = 'offline' THEN 'offline'
  ELSE 'online'
END
FROM _old_product_taxonomy o
WHERE p.id = o.product_id;

UPDATE public.categories
SET sort_order = sort_order + 1000
WHERE sort_order < 1000;

UPDATE public.subcategories
SET slug = 'old_' || id::text,
    sort_order = sort_order + 5000
WHERE slug NOT LIKE 'old_%';

INSERT INTO public.categories (slug, name_ru, name_kk, emoji, sort_order)
VALUES
  ('lessons', 'Уроки', 'Сабақтар', '🧑‍🏫', 1),
  ('consultations', 'Консультации', 'Кеңестер', '💁‍♀️', 2),
  ('courses', 'Курсы', 'Курстар', '🎓', 3),
  ('guides', 'Гайды', 'Гайдтар', '📑', 4),
  ('checklists', 'Чек-листы', 'Чек-листтер', '🗒️', 5),
  ('templates', 'Шаблоны', 'Үлгілер', '🗂️', 6),
  ('books', 'Книги', 'Кітаптар', '📚', 7),
  ('programs', 'Программы', 'Бағдарламалар', '📋', 8),
  ('memberships', 'Абонементы', 'Абонементтер', '💳', 9),
  ('services', 'Сервисы', 'Сервистер', '🎵', 10),
  ('communities', 'Сообщества', 'Қауымдастықтар', '👥', 11),
  ('events', 'События', 'Іс-шаралар', '🎟️', 12)
ON CONFLICT (slug) DO UPDATE SET
  name_ru = EXCLUDED.name_ru,
  name_kk = EXCLUDED.name_kk,
  emoji = EXCLUDED.emoji,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.subcategories (category_id, slug, emoji, name_ru, name_kk, sort_order)
SELECT c.id, v.slug, v.emoji, v.name_ru, v.name_kk, v.sort_order
FROM public.categories c
JOIN (
  VALUES
    ('lessons', 'individual', '👤', 'Индивидуально', 'Жеке', 1),
    ('lessons', 'group', '👥', 'В группе', 'Топта', 2),
    ('books', 'ebooks', '📱', 'Электронные', 'Электронды', 1),
    ('books', 'audiobooks', '🎧', 'Аудиокниги', 'Аудиокітаптар', 2),
    ('programs', 'workouts', '🏋️', 'Тренировки', 'Жаттығулар', 1),
    ('programs', 'nutrition', '🥗', 'Питание', 'Тамақтану', 2),
    ('programs', 'education', '🎓', 'Обучение', 'Оқу', 3),
    ('events', 'business', '💼', 'Деловые', 'Іскерлік', 1),
    ('events', 'educational', '📖', 'Обучающие', 'Оқыту', 2),
    ('events', 'entertainment', '🎮', 'Развлекательные', 'Ойын-сауық', 3),
    ('events', 'sports', '⚽', 'Спортивные', 'Спорттық', 4),
    ('events', 'exams', '📝', 'Экзамены', 'Емтихандар', 5)
) AS v(cat_slug, slug, emoji, name_ru, name_kk, sort_order)
  ON c.slug = v.cat_slug
ON CONFLICT (category_id, slug) DO UPDATE SET
  emoji = EXCLUDED.emoji,
  name_ru = EXCLUDED.name_ru,
  name_kk = EXCLUDED.name_kk,
  sort_order = EXCLUDED.sort_order;

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'lessons'),
  subcategory_id = (
    SELECT sc.id FROM public.subcategories sc
    JOIN public.categories c ON c.id = sc.category_id
    WHERE c.slug = 'lessons'
      AND sc.slug = CASE
        WHEN o.old_sub_slug = 'group' OR o.old_lesson_format = 'group' THEN 'group'
        ELSE 'individual'
      END
  ),
  product_format = 'online'
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'online-lessons';

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'courses'),
  subcategory_id = NULL,
  product_format = 'online'
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'materials'
  AND o.old_sub_slug = 'video-courses';

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'books'),
  subcategory_id = (
    SELECT sc.id FROM public.subcategories sc
    JOIN public.categories c ON c.id = sc.category_id
    WHERE c.slug = 'books' AND sc.slug = 'ebooks'
  ),
  product_format = 'online'
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'materials'
  AND o.old_sub_slug = 'ebooks';

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'templates'),
  subcategory_id = NULL,
  product_format = 'online'
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'materials'
  AND coalesce(o.old_sub_slug, '') NOT IN ('video-courses', 'ebooks');

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'memberships'),
  subcategory_id = NULL
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'subscriptions';

UPDATE public.products p
SET
  category_id = (SELECT id FROM public.categories WHERE slug = 'events'),
  subcategory_id = NULL
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'events';

UPDATE public.products p
SET
  subcategory_id = (
    SELECT sc.id FROM public.subcategories sc
    JOIN public.categories c ON c.id = sc.category_id
    WHERE c.slug = 'lessons'
      AND sc.slug = CASE WHEN o.old_sub_slug = 'group' OR o.old_lesson_format = 'group' THEN 'group' ELSE 'individual' END
  )
FROM _old_product_taxonomy o
WHERE p.id = o.product_id
  AND o.old_cat_slug = 'lessons';

UPDATE public.products p
SET subcategory_id = NULL
FROM public.categories c
WHERE p.category_id = c.id
  AND p.subcategory_id IN (SELECT id FROM public.subcategories WHERE slug LIKE 'old_%');

UPDATE public.topics t
SET subcategory_id = NULL
WHERE t.subcategory_id IN (SELECT id FROM public.subcategories WHERE slug LIKE 'old_%');

WITH mapped_topics AS (
  SELECT
    t.id,
    CASE ot.old_cat_slug
      WHEN 'online-lessons' THEN (SELECT id FROM public.categories WHERE slug = 'lessons')
      WHEN 'materials' THEN (SELECT id FROM public.categories WHERE slug = 'courses')
      WHEN 'subscriptions' THEN (SELECT id FROM public.categories WHERE slug = 'memberships')
      ELSE t.category_id
    END AS target_category_id,
    t.normalized_name
  FROM public.topics t
  JOIN _old_topic_taxonomy ot ON ot.topic_id = t.id
  WHERE ot.old_cat_slug IN ('online-lessons', 'materials', 'subscriptions')
),
dedup_keep AS (
  SELECT DISTINCT ON (mt.target_category_id, mt.normalized_name)
    mt.id,
    mt.target_category_id
  FROM mapped_topics mt
  WHERE NOT EXISTS (
    SELECT 1 FROM public.topics existing
    WHERE existing.category_id = mt.target_category_id
      AND existing.normalized_name = mt.normalized_name
      AND existing.id <> mt.id
  )
  ORDER BY mt.target_category_id, mt.normalized_name, mt.id
)
UPDATE public.topics t
SET category_id = dk.target_category_id,
    subcategory_id = NULL
FROM dedup_keep dk
WHERE t.id = dk.id;

DELETE FROM public.topics t
USING _old_topic_taxonomy ot
WHERE t.id = ot.topic_id
  AND ot.old_cat_slug IN ('online-lessons', 'materials', 'subscriptions');

DELETE FROM public.subcategories
WHERE slug LIKE 'old_%';

DELETE FROM public.categories
WHERE slug IN ('online-lessons', 'materials', 'subscriptions');

CREATE OR REPLACE FUNCTION public.normalize_topic_key(txt text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      lower(
        regexp_replace(
          coalesce(txt, ''),
          '[^[:alnum:][:space:]]+',
          ' ',
          'g'
        )
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.normalize_topic_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_topic_key(text) TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.public_products
WITH (security_invoker = false, security_barrier = true) AS
SELECT
  p.id,
  p.slug,
  p.title,
  p.headline,
  p.image_url,
  p.price,
  p.has_schedule,
  p.created_at,
  p.category_id,
  c.slug AS category_slug,
  c.name_ru AS category_name_ru,
  c.name_kk AS category_name_kk,
  c.emoji AS category_emoji,
  p.subcategory_id,
  sc.slug AS subcategory_slug,
  sc.name_ru AS subcategory_name_ru,
  sc.name_kk AS subcategory_name_kk,
  p.lesson_format,
  p.event_starts_at,
  p.capacity,
  p.billing_period,
  pr.handle AS seller_handle,
  pr.display_name AS seller_display_name,
  pr.avatar_url AS seller_avatar_url,
  pr.type AS seller_type,
  coalesce(rat.avg_rating, 0)::numeric(3,2) AS avg_rating,
  coalesce(rat.review_count, 0)::int AS review_count,
  coalesce(sc.emoji, '') AS subcategory_emoji,
  p.product_format,
  p.topic
FROM public.products p
JOIN public.categories c ON c.id = p.category_id
LEFT JOIN public.subcategories sc ON sc.id = p.subcategory_id
JOIN public.creator_accounts ca ON ca.id = p.creator_account_id
JOIN public.profiles pr ON pr.id = ca.profile_id
LEFT JOIN LATERAL (
  SELECT avg(rv.rating)::numeric AS avg_rating, count(*)::int AS review_count
  FROM public.product_reviews rv
  WHERE rv.product_id = p.id
) rat ON true
WHERE p.is_active = true
  AND p.is_paused = false
  AND p.is_published = true
  AND coalesce(ca.is_blocked, false) = false
  AND (
    c.slug <> 'events'
    OR p.event_starts_at IS NULL
    OR p.event_starts_at > now()
  );

REVOKE ALL ON public.public_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_products TO anon, authenticated;
GRANT ALL ON public.public_products TO service_role;

DROP FUNCTION IF EXISTS public.get_catalog_taxonomy();

CREATE OR REPLACE FUNCTION public.get_catalog_taxonomy(p_format text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH fmt AS (
    SELECT CASE
      WHEN p_format IN ('online', 'offline') THEN p_format
      ELSE NULL
    END AS val
  ),
  sales AS (
    SELECT
      sp.product_id,
      count(*)::int AS purchase_count
    FROM public.simple_purchases sp
    WHERE sp.status = 'completed'
      AND sp.product_id IS NOT NULL
    GROUP BY sp.product_id
  ),
  scoped_products AS (
    SELECT
      pp.id,
      pp.category_id,
      pp.subcategory_id,
      pp.subcategory_slug,
      pp.created_at,
      pp.topic,
      coalesce(s.purchase_count, 0)::int AS purchase_count
    FROM public.public_products pp
    CROSS JOIN fmt
    LEFT JOIN sales s ON s.product_id = pp.id
    WHERE fmt.val IS NULL OR pp.product_format = fmt.val
  ),
  cat_stats AS (
    SELECT
      category_id,
      count(*)::int AS product_count,
      coalesce(sum(purchase_count), 0)::int AS purchase_count
    FROM scoped_products
    GROUP BY category_id
  ),
  sub_stats AS (
    SELECT
      subcategory_id,
      count(*)::int AS product_count,
      coalesce(sum(purchase_count), 0)::int AS purchase_count
    FROM scoped_products
    WHERE subcategory_id IS NOT NULL
    GROUP BY subcategory_id
  ),
  expanded_topics AS (
    SELECT
      sp.category_id,
      sp.subcategory_slug,
      btrim(raw_t.val) AS topic_name,
      public.normalize_topic_key(raw_t.val) AS normalized_name,
      sp.purchase_count,
      sp.created_at
    FROM scoped_products sp
    CROSS JOIN LATERAL unnest(regexp_split_to_array(coalesce(sp.topic, ''), ',')) AS raw_t(val)
    WHERE btrim(raw_t.val) <> ''
      AND public.normalize_topic_key(raw_t.val) <> ''
  ),
  topic_by_sub AS (
    SELECT
      category_id,
      normalized_name,
      subcategory_slug,
      count(*)::int AS product_count,
      coalesce(sum(purchase_count), 0)::int AS purchase_count,
      max(created_at) AS newest_at
    FROM expanded_topics
    WHERE subcategory_slug IS NOT NULL
    GROUP BY category_id, normalized_name, subcategory_slug
  ),
  topic_by_sub_json AS (
    SELECT
      category_id,
      normalized_name,
      jsonb_object_agg(
        subcategory_slug,
        jsonb_build_object(
          'product_count', product_count,
          'purchase_count', purchase_count,
          'newest_at', newest_at
        )
      ) AS by_subcategory
    FROM topic_by_sub
    GROUP BY category_id, normalized_name
  ),
  topic_agg AS (
    SELECT
      et.category_id,
      et.normalized_name,
      (array_agg(et.topic_name ORDER BY et.created_at DESC))[1] AS name,
      count(*)::int AS product_count,
      coalesce(sum(et.purchase_count), 0)::int AS purchase_count,
      max(et.created_at) AS newest_at
    FROM expanded_topics et
    GROUP BY et.category_id, et.normalized_name
  ),
  topic_json AS (
    SELECT
      ta.category_id,
      jsonb_agg(
        jsonb_build_object(
          'name', ta.name,
          'normalized_name', ta.normalized_name,
          'product_count', ta.product_count,
          'purchase_count', ta.purchase_count,
          'newest_at', ta.newest_at,
          'by_subcategory', coalesce(tbs.by_subcategory, '{}'::jsonb)
        )
        ORDER BY ta.purchase_count DESC, ta.newest_at DESC, ta.name ASC
      ) AS items
    FROM topic_agg ta
    LEFT JOIN topic_by_sub_json tbs
      ON tbs.category_id = ta.category_id
     AND tbs.normalized_name = ta.normalized_name
    GROUP BY ta.category_id
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'slug', c.slug,
        'name_ru', c.name_ru,
        'name_kk', c.name_kk,
        'emoji', c.emoji,
        'sort_order', c.sort_order,
        'product_count', coalesce(cs.product_count, 0),
        'purchase_count', coalesce(cs.purchase_count, 0),
        'subcategories', coalesce(subcats.items, '[]'::jsonb),
        'topics', coalesce(tj.items, '[]'::jsonb)
      )
      ORDER BY c.sort_order, c.slug
    ),
    '[]'::jsonb
  )
  FROM public.categories c
  LEFT JOIN cat_stats cs ON cs.category_id = c.id
  LEFT JOIN topic_json tj ON tj.category_id = c.id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', sc.id,
        'slug', sc.slug,
        'emoji', sc.emoji,
        'name_ru', sc.name_ru,
        'name_kk', sc.name_kk,
        'sort_order', sc.sort_order,
        'product_count', coalesce(ss.product_count, 0),
        'purchase_count', coalesce(ss.purchase_count, 0)
      )
      ORDER BY sc.sort_order, sc.slug
    ) AS items
    FROM public.subcategories sc
    LEFT JOIN sub_stats ss ON ss.subcategory_id = sc.id
    WHERE sc.category_id = c.id
  ) subcats ON true;
$$;

REVOKE ALL ON FUNCTION public.get_catalog_taxonomy(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_catalog_taxonomy(text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_catalog_price_bounds(
  p_category_slug text,
  p_format text DEFAULT NULL
)
RETURNS TABLE (
  min_price numeric,
  max_price numeric,
  has_products boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    coalesce(min(pp.price), 0)::numeric AS min_price,
    coalesce(max(pp.price), 0)::numeric AS max_price,
    count(*) > 0 AS has_products
  FROM public.public_products pp
  WHERE pp.category_slug = nullif(btrim(coalesce(p_category_slug, '')), '')
    AND (
      p_format IS NULL
      OR p_format NOT IN ('online', 'offline')
      OR pp.product_format = p_format
    );
$$;

REVOKE ALL ON FUNCTION public.get_catalog_price_bounds(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_catalog_price_bounds(text, text)
  TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.search_catalog(
  text, text, text, text, text, numeric, numeric, text, integer, integer, boolean
);

CREATE OR REPLACE FUNCTION public.search_catalog(
  q text DEFAULT NULL,
  p_category_slug text DEFAULT NULL,
  p_subcategory_slug text DEFAULT NULL,
  p_lesson_format text DEFAULT NULL,
  p_billing_period text DEFAULT NULL,
  p_min numeric DEFAULT NULL,
  p_max numeric DEFAULT NULL,
  p_sort text DEFAULT 'best',
  p_limit int DEFAULT 24,
  p_offset int DEFAULT 0,
  p_only_new boolean DEFAULT false,
  p_format text DEFAULT NULL,
  p_topic text DEFAULT NULL,
  p_only_purchased boolean DEFAULT false,
  p_w_pop numeric DEFAULT 0.6,
  p_w_qual numeric DEFAULT 0.4,
  p_bayesian_m numeric DEFAULT 5
)
RETURNS TABLE (
  id uuid,
  slug text,
  title text,
  headline text,
  image_url text,
  price numeric,
  has_schedule boolean,
  created_at timestamptz,
  category_id uuid,
  category_slug text,
  category_name_ru text,
  category_name_kk text,
  category_emoji text,
  subcategory_id uuid,
  subcategory_slug text,
  subcategory_name_ru text,
  subcategory_name_kk text,
  lesson_format text,
  event_starts_at timestamptz,
  capacity int,
  billing_period text,
  seller_handle text,
  seller_display_name text,
  seller_avatar_url text,
  seller_type text,
  avg_rating numeric,
  review_count int,
  subcategory_emoji text,
  product_format text,
  topic text,
  purchase_count int
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  q_norm text;
  cat_slug text;
  sub_slug text;
  lesson_fmt text;
  billing text;
  prod_fmt text;
  topic_norm text;
  sort_key text;
  lim int;
  off int;
  only_new boolean;
  only_purchased boolean;
  platform_c numeric;
  m_val numeric;
  w_pop numeric;
  w_qual numeric;
BEGIN
  q_norm := public.immutable_unaccent(lower(btrim(coalesce(q, ''))));
  cat_slug := nullif(btrim(coalesce(p_category_slug, '')), '');
  sub_slug := nullif(btrim(coalesce(p_subcategory_slug, '')), '');
  lesson_fmt := CASE
    WHEN p_lesson_format IN ('individual', 'group') THEN p_lesson_format
    ELSE NULL
  END;
  billing := CASE
    WHEN p_billing_period IN ('month', 'quarter', 'year') THEN p_billing_period
    ELSE NULL
  END;
  prod_fmt := CASE
    WHEN p_format IN ('online', 'offline') THEN p_format
    ELSE NULL
  END;
  topic_norm := nullif(public.normalize_topic_key(p_topic), '');
  sort_key := CASE lower(coalesce(p_sort, 'best'))
    WHEN 'price_asc' THEN 'budget'
    WHEN 'price_ascending' THEN 'budget'
    WHEN 'price' THEN 'budget'
    WHEN 'budget' THEN 'budget'
    WHEN 'price_desc' THEN 'price_desc'
    WHEN 'price_descending' THEN 'price_desc'
    WHEN 'rating' THEN 'rating'
    WHEN 'popular' THEN 'bestsellers'
    WHEN 'bestsellers' THEN 'bestsellers'
    WHEN 'for_you' THEN 'for_you'
    WHEN 'trending' THEN 'trending'
    WHEN 'newest' THEN 'newest'
    WHEN 'oldest' THEN 'oldest'
    WHEN 'best' THEN 'best'
    ELSE 'best'
  END;
  lim := least(greatest(coalesce(p_limit, 24), 1), 48);
  off := least(greatest(coalesce(p_offset, 0), 0), 10000);
  only_new := coalesce(p_only_new, false);
  only_purchased := coalesce(p_only_purchased, false);
  m_val := greatest(coalesce(p_bayesian_m, 5), 0);
  w_pop := coalesce(p_w_pop, 0.6);
  w_qual := coalesce(p_w_qual, 0.4);

  SELECT coalesce(avg(rv.rating)::numeric, 0)
  INTO platform_c
  FROM public.product_reviews rv;

  RETURN QUERY
  WITH sales AS (
    SELECT
      sp.product_id,
      count(*)::int AS total_sales,
      count(*) FILTER (WHERE coalesce(sp.confirmed_at, sp.created_at) >= now() - interval '30 days')::int AS sales_30d,
      count(*) FILTER (WHERE coalesce(sp.confirmed_at, sp.created_at) >= now() - interval '7 days')::int AS sales_7d,
      count(*) FILTER (
        WHERE coalesce(sp.confirmed_at, sp.created_at) >= now() - interval '14 days'
          AND coalesce(sp.confirmed_at, sp.created_at) < now() - interval '7 days'
      )::int AS sales_prev_7d
    FROM public.simple_purchases sp
    WHERE sp.status = 'completed'
      AND sp.product_id IS NOT NULL
    GROUP BY sp.product_id
  ),
  filtered AS (
    SELECT
      pp.*,
      coalesce(st.total_sales, 0)::int AS total_sales,
      coalesce(st.sales_30d, 0)::int AS sales_30d,
      coalesce(st.sales_7d, 0)::int AS sales_7d,
      coalesce(st.sales_prev_7d, 0)::int AS sales_prev_7d
    FROM public.public_products pp
    LEFT JOIN sales st ON st.product_id = pp.id
    WHERE (cat_slug IS NULL OR pp.category_slug = cat_slug)
      AND (sub_slug IS NULL OR pp.subcategory_slug = sub_slug)
      AND (lesson_fmt IS NULL OR pp.lesson_format = lesson_fmt)
      AND (billing IS NULL OR pp.billing_period = billing)
      AND (prod_fmt IS NULL OR pp.product_format = prod_fmt)
      AND (p_min IS NULL OR pp.price >= p_min)
      AND (p_max IS NULL OR pp.price <= p_max)
      AND (NOT only_new OR pp.created_at >= now() - interval '30 days')
      AND (NOT only_purchased OR coalesce(st.total_sales, 0) > 0)
      AND (
        topic_norm IS NULL
        OR EXISTS (
          SELECT 1
          FROM unnest(regexp_split_to_array(coalesce(pp.topic, ''), ',')) AS t_item(val)
          WHERE public.normalize_topic_key(t_item.val) = topic_norm
        )
      )
      AND (sort_key <> 'rating' OR pp.review_count > 0)
      AND (sort_key NOT IN ('bestsellers', 'for_you') OR coalesce(st.total_sales, 0) > 0)
      AND (
        sort_key <> 'trending'
        OR (coalesce(st.sales_7d, 0) > 0 AND st.sales_7d > coalesce(st.sales_prev_7d, 0))
      )
      AND (
        q_norm = ''
        OR public.immutable_unaccent(lower(pp.title)) ILIKE '%' || q_norm || '%'
        OR public.immutable_unaccent(lower(coalesce(pp.headline, ''))) ILIKE '%' || q_norm || '%'
        OR public.immutable_unaccent(lower(coalesce(pp.seller_display_name, ''))) ILIKE '%' || q_norm || '%'
        OR public.immutable_unaccent(lower(coalesce(pp.topic, ''))) ILIKE '%' || q_norm || '%'
        OR similarity(public.immutable_unaccent(lower(pp.title)), q_norm) >= 0.15
        OR similarity(public.immutable_unaccent(lower(coalesce(pp.headline, ''))), q_norm) >= 0.15
        OR similarity(public.immutable_unaccent(lower(coalesce(pp.seller_display_name, ''))), q_norm) >= 0.15
      )
  ),
  scored AS (
    SELECT
      f.*,
      max(f.total_sales) OVER () AS max_sales,
      CASE
        WHEN f.review_count > 0 AND (f.review_count + m_val) > 0
          THEN ((f.review_count::numeric / (f.review_count + m_val)) * f.avg_rating)
             + ((m_val / (f.review_count + m_val)) * platform_c)
        ELSE platform_c
      END AS rating_score
    FROM filtered f
  )
  SELECT
    s.id,
    s.slug,
    s.title,
    s.headline,
    s.image_url,
    s.price,
    s.has_schedule,
    s.created_at,
    s.category_id,
    s.category_slug,
    s.category_name_ru,
    s.category_name_kk,
    s.category_emoji,
    s.subcategory_id,
    s.subcategory_slug,
    s.subcategory_name_ru,
    s.subcategory_name_kk,
    s.lesson_format,
    s.event_starts_at,
    s.capacity,
    s.billing_period,
    s.seller_handle,
    s.seller_display_name,
    s.seller_avatar_url,
    s.seller_type,
    s.avg_rating,
    s.review_count,
    s.subcategory_emoji,
    s.product_format,
    s.topic,
    s.total_sales AS purchase_count
  FROM scored s
  ORDER BY
    CASE WHEN sort_key = 'best' THEN (s.total_sales > 0 OR s.review_count > 0)::int END DESC NULLS LAST,
    CASE WHEN sort_key = 'best' THEN
      (
        w_pop * (CASE WHEN s.max_sales > 0 THEN ln(1.0 + s.total_sales) / ln(1.0 + s.max_sales) ELSE 0 END)
        + w_qual * (s.rating_score / 5.0)
      )
    END DESC NULLS LAST,
    CASE WHEN sort_key = 'newest' THEN s.created_at END DESC NULLS LAST,
    CASE WHEN sort_key = 'oldest' THEN s.created_at END ASC NULLS LAST,
    CASE WHEN sort_key = 'budget' THEN s.price END ASC NULLS LAST,
    CASE WHEN sort_key = 'price_desc' THEN s.price END DESC NULLS LAST,
    CASE WHEN sort_key = 'rating' THEN s.avg_rating END DESC NULLS LAST,
    CASE WHEN sort_key = 'rating' THEN s.review_count END DESC NULLS LAST,
    CASE WHEN sort_key IN ('bestsellers', 'for_you') THEN s.total_sales END DESC NULLS LAST,
    CASE WHEN sort_key = 'trending' THEN s.sales_7d - s.sales_prev_7d END DESC NULLS LAST,
    CASE WHEN sort_key = 'trending' THEN s.sales_7d END DESC NULLS LAST,
    s.created_at DESC NULLS LAST,
    s.id ASC
  LIMIT lim
  OFFSET off;
END;
$$;

REVOKE ALL ON FUNCTION public.search_catalog(
  text, text, text, text, text, numeric, numeric, text, integer, integer, boolean, text, text, boolean, numeric, numeric, numeric
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_catalog(
  text, text, text, text, text, numeric, numeric, text, integer, integer, boolean, text, text, boolean, numeric, numeric, numeric
) TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.user_catalog_preferences (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_category_slug text,
  product_format text NOT NULL DEFAULT 'any' CHECK (product_format IN ('any', 'online', 'offline')),
  sort_mode text NOT NULL DEFAULT 'best' CHECK (sort_mode IN ('best', 'budget')),
  last_interest jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.user_catalog_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_catalog_preferences TO authenticated;
GRANT ALL ON TABLE public.user_catalog_preferences TO service_role;

ALTER TABLE public.user_catalog_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_catalog_preferences_select ON public.user_catalog_preferences;
CREATE POLICY user_catalog_preferences_select
  ON public.user_catalog_preferences
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = auth_user_id);

DROP POLICY IF EXISTS user_catalog_preferences_insert ON public.user_catalog_preferences;
CREATE POLICY user_catalog_preferences_insert
  ON public.user_catalog_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = auth_user_id);

DROP POLICY IF EXISTS user_catalog_preferences_update ON public.user_catalog_preferences;
CREATE POLICY user_catalog_preferences_update
  ON public.user_catalog_preferences
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = auth_user_id)
  WITH CHECK ((SELECT auth.uid()) = auth_user_id);

DROP POLICY IF EXISTS user_catalog_preferences_delete ON public.user_catalog_preferences;
CREATE POLICY user_catalog_preferences_delete
  ON public.user_catalog_preferences
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = auth_user_id);

COMMIT;
