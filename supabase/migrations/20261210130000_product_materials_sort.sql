ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS materials_sort_mode text NOT NULL DEFAULT 'manual'
  CHECK (materials_sort_mode IN ('manual', 'newest', 'oldest'));
