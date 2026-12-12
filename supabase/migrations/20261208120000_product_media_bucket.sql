-- Бакет обложек продуктов и фото в объявлениях. Раньше его создавали вручную, поэтому в
-- тестовом проекте его не было и фото не загружались. Картинки открываются по публичной
-- ссылке (/storage/v1/object/public/product-media/...), запись идёт только через функцию
-- upload-product-media (service role), поэтому политик для anon/authenticated не нужно.
-- Если бакет уже есть, ничего не меняется.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('product-media', 'product-media', true, 52428800)
ON CONFLICT (id) DO NOTHING;
