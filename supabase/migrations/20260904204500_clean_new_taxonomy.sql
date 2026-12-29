-- Очистка старых категорий и подкатегорий, установка новой структуры Dostup

BEGIN;

-- Временный сдвиг старых подкатегорий
UPDATE public.subcategories SET slug = 'old_' || id::text, sort_order = sort_order + 5000;

-- Resolve category IDs by slug: the IDs created by the previous migration are generated per database.
WITH desired_subcategories (id, category_slug, slug, name_ru, name_kk, sort_order) AS (
  VALUES
    -- Онлайн-уроки
    ('c1000000-0000-0000-0000-000000000001'::uuid, 'online-lessons', 'individual', 'Индивидуально', 'Жеке', 1),
    ('c1000000-0000-0000-0000-000000000002'::uuid, 'online-lessons', 'group', 'Групповые занятия', 'Топтық сабақтар', 2),
    -- Материалы
    ('c2000000-0000-0000-0000-000000000001'::uuid, 'materials', 'video-courses', '🎥 Видеокурсы', '🎥 Бейнекурстар', 1),
    ('c2000000-0000-0000-0000-000000000002'::uuid, 'materials', 'ebooks', '📚 Электронные книги', '📚 Электронды кітаптар', 2),
    ('c2000000-0000-0000-0000-000000000003'::uuid, 'materials', 'files', '📁 Файлы', '📁 Файлдар', 3),
    -- Подписки
    ('c3000000-0000-0000-0000-000000000001'::uuid, 'subscriptions', 'online', '🌐 Онлайн', '🌐 Онлайн', 1),
    ('c3000000-0000-0000-0000-000000000002'::uuid, 'subscriptions', 'offline', '📍 Офлайн', '📍 Офлайн', 2),
    -- Мероприятия
    ('c4000000-0000-0000-0000-000000000001'::uuid, 'events', 'online', '🌐 Онлайн', '🌐 Онлайн', 1),
    ('c4000000-0000-0000-0000-000000000002'::uuid, 'events', 'offline', '📍 Офлайн', '📍 Офлайн', 2)
)
INSERT INTO public.subcategories (id, category_id, slug, name_ru, name_kk, sort_order)
SELECT desired.id, category.id, desired.slug, desired.name_ru, desired.name_kk, desired.sort_order
FROM desired_subcategories desired
JOIN public.categories category ON category.slug = desired.category_slug
ON CONFLICT (id) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  slug = EXCLUDED.slug,
  name_ru = EXCLUDED.name_ru,
  name_kk = EXCLUDED.name_kk,
  sort_order = EXCLUDED.sort_order;

-- 2. Обновление существующих продуктов
UPDATE public.products
SET category_id = (SELECT id FROM public.categories WHERE slug = 'materials'),
    subcategory_id = 'c2000000-0000-0000-0000-000000000001'::uuid
WHERE category_id = '55b366d7-2742-4cee-a697-b02814981d27'::uuid;

UPDATE public.products
SET subcategory_id = CASE
  WHEN lesson_format = 'group' THEN 'c1000000-0000-0000-0000-000000000002'::uuid
  ELSE 'c1000000-0000-0000-0000-000000000001'::uuid
END
WHERE category_id = (SELECT id FROM public.categories WHERE slug = 'online-lessons');

UPDATE public.products
SET subcategory_id = 'c2000000-0000-0000-0000-000000000002'::uuid
WHERE category_id = (SELECT id FROM public.categories WHERE slug = 'materials') AND subcategory_id NOT IN ('c2000000-0000-0000-0000-000000000001'::uuid, 'c2000000-0000-0000-0000-000000000002'::uuid, 'c2000000-0000-0000-0000-000000000003'::uuid);

UPDATE public.products
SET subcategory_id = 'c3000000-0000-0000-0000-000000000001'::uuid
WHERE category_id = (SELECT id FROM public.categories WHERE slug = 'subscriptions') AND subcategory_id NOT IN ('c3000000-0000-0000-0000-000000000001'::uuid, 'c3000000-0000-0000-0000-000000000002'::uuid);

UPDATE public.products
SET subcategory_id = 'c4000000-0000-0000-0000-000000000001'::uuid
WHERE category_id = (SELECT id FROM public.categories WHERE slug = 'events') AND subcategory_id NOT IN ('c4000000-0000-0000-0000-000000000001'::uuid, 'c4000000-0000-0000-0000-000000000002'::uuid);

-- 3. Удаление старых подкатегорий
DELETE FROM public.subcategories
WHERE id NOT IN (
  'c1000000-0000-0000-0000-000000000001'::uuid,
  'c1000000-0000-0000-0000-000000000002'::uuid,
  'c2000000-0000-0000-0000-000000000001'::uuid,
  'c2000000-0000-0000-0000-000000000002'::uuid,
  'c2000000-0000-0000-0000-000000000003'::uuid,
  'c3000000-0000-0000-0000-000000000001'::uuid,
  'c3000000-0000-0000-0000-000000000002'::uuid,
  'c4000000-0000-0000-0000-000000000001'::uuid,
  'c4000000-0000-0000-0000-000000000002'::uuid
);

-- 4. Удаление категории 'courses'
DELETE FROM public.categories WHERE slug = 'courses';

-- 5. Порядок отображения 4 основных категорий
UPDATE public.categories SET sort_order = 1 WHERE slug = 'online-lessons';
UPDATE public.categories SET sort_order = 2 WHERE slug = 'materials';
UPDATE public.categories SET sort_order = 3 WHERE slug = 'subscriptions';
UPDATE public.categories SET sort_order = 4 WHERE slug = 'events';

COMMIT;
