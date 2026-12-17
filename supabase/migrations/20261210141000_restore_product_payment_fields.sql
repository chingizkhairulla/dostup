-- Current editor and checkout write these optional fields. Some deployed
-- projects removed them after moving payment details into payment_methods.
-- Keep the normalized tables and existing tariff details intact.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS kaspi_link text,
  ADD COLUMN IF NOT EXISTS kaspi_phone text;
