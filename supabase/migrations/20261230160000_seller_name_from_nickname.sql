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
      SELECT nickname INTO NEW.display_name FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id;
    END IF;
  ELSIF NEW.auth_user_id IS NOT NULL AND btrim(coalesce(NEW.display_name, '')) = '' THEN
    SELECT nickname INTO NEW.display_name FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id;
    IF NEW.handle IS NULL THEN
      NEW.handle := public.allocate_profile_handle(NEW.display_name, NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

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
    AND (
      (type = 'buyer' AND first_name IS NULL AND last_name IS NULL)
      OR (type IN ('creator', 'school') AND display_name = OLD.nickname)
    );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_ensure_nickname() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nicknames_sync_buyer_name() FROM PUBLIC, anon, authenticated;
