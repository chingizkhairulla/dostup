-- One name per account: a buyer profile keeps the person's first and last name.
-- display_name of a buyer is always derived from them (or the nickname while both are empty),
-- so messages, the schedule and the seller's "Buyers" list, which read display_name, follow at once.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS last_name text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_first_name_length;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_first_name_length CHECK (char_length(first_name) <= 60);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_last_name_length;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_last_name_length CHECK (char_length(last_name) <= 60);

CREATE OR REPLACE FUNCTION public.profiles_ensure_nickname()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  full_name text;
BEGIN
  NEW.first_name := nullif(btrim(NEW.first_name), '');
  NEW.last_name := nullif(btrim(NEW.last_name), '');

  IF NEW.auth_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id) THEN
    INSERT INTO public.nicknames (auth_user_id, nickname)
    SELECT u.id, public.suggest_nickname(u.email)
    FROM auth.users u
    WHERE u.id = NEW.auth_user_id
    ON CONFLICT (auth_user_id) DO NOTHING;
  END IF;

  IF NEW.type = 'buyer' THEN
    full_name := btrim(concat_ws(' ', NEW.first_name, NEW.last_name));
    IF full_name <> '' THEN
      NEW.display_name := full_name;
    ELSIF NEW.auth_user_id IS NOT NULL THEN
      -- No name yet: the nickname stands in for it.
      SELECT nickname INTO NEW.display_name FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_ensure_nickname ON public.profiles;
CREATE TRIGGER profiles_ensure_nickname
  BEFORE INSERT OR UPDATE OF auth_user_id, first_name, last_name, display_name
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_ensure_nickname();

-- A buyer without a name shows the nickname, so a new nickname shows up too.
CREATE OR REPLACE FUNCTION public.nicknames_sync_buyer_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  UPDATE public.profiles
  SET display_name = NEW.nickname
  WHERE auth_user_id = NEW.auth_user_id
    AND type = 'buyer'
    AND first_name IS NULL
    AND last_name IS NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nicknames_sync_buyer_name ON public.nicknames;
CREATE TRIGGER nicknames_sync_buyer_name
  AFTER UPDATE OF nickname
  ON public.nicknames
  FOR EACH ROW
  WHEN (OLD.nickname IS DISTINCT FROM NEW.nickname)
  EXECUTE FUNCTION public.nicknames_sync_buyer_name();

-- Existing accounts: the old profile name is split, the first word into the first name, the rest
-- into the last name. A name the system filled in from the nickname is not a real name: both stay empty.
UPDATE public.profiles p
SET first_name = left(split_part(btrim(p.display_name), ' ', 1), 60),
    last_name = nullif(left(btrim(substr(btrim(p.display_name), length(split_part(btrim(p.display_name), ' ', 1)) + 1)), 60), '')
WHERE p.type = 'buyer'
  AND p.first_name IS NULL
  AND p.last_name IS NULL
  AND btrim(coalesce(p.display_name, '')) <> ''
  AND p.display_name NOT LIKE 'buyer:%'
  AND NOT EXISTS (
    SELECT 1 FROM public.nicknames n
    WHERE n.auth_user_id = p.auth_user_id AND lower(n.nickname) = lower(btrim(p.display_name))
  );

REVOKE ALL ON FUNCTION public.profiles_ensure_nickname() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nicknames_sync_buyer_name() FROM PUBLIC, anon, authenticated;
