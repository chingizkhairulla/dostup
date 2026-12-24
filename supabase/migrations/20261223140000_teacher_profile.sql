ALTER TABLE public.product_teachers
  ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS product_teachers_product_profile_key
  ON public.product_teachers (product_id, profile_id);

CREATE INDEX IF NOT EXISTS product_teachers_profile_id_idx
  ON public.product_teachers (profile_id);
