-- Nicknames: one per person (auth user), shared by all of their profiles.
-- Rules: a-z 0-9 . _ ; 3–30 chars; no leading/trailing dot, no "..";
-- reserved words cannot be taken. Uniqueness is enforced here, not only in the UI.

CREATE OR REPLACE FUNCTION public.nickname_is_valid(p_nickname text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    p_nickname ~ '^[a-z0-9._]{3,30}$'
    AND p_nickname !~ '(^\.|\.$|\.\.)'
    AND p_nickname NOT IN ('admin', 'administrator', 'support', 'help', 'dostup', 'moderator'),
    false
  )
$$;

CREATE TABLE IF NOT EXISTS public.nicknames (
  -- No cascade on purpose: an auth user cannot be deleted while holding a nickname.
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  nickname text NOT NULL UNIQUE CHECK (public.nickname_is_valid(nickname)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON TABLE public.nicknames TO service_role;
REVOKE ALL ON TABLE public.nicknames FROM PUBLIC, anon, authenticated;

ALTER TABLE public.nicknames ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct access to nicknames" ON public.nicknames;
CREATE POLICY "No direct access to nicknames"
  ON public.nicknames
  FOR ALL
  USING (false)
  WITH CHECK (false);

-- Free nickname suggested from an email: local part, cleaned, then name1, name2… if taken.
CREATE OR REPLACE FUNCTION public.suggest_nickname(p_email text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  base text := lower(split_part(coalesce(p_email, ''), '@', 1));
  candidate text;
  n int := 0;
BEGIN
  base := regexp_replace(base, '[^a-z0-9._]', '', 'g');
  base := regexp_replace(base, '\.{2,}', '.', 'g');
  base := btrim(base, '.');
  -- ponytail: 25 leaves room for up to 5 digits of suffix
  base := rtrim(left(base, 25), '.');
  IF NOT public.nickname_is_valid(base) THEN
    base := 'user';
  END IF;

  candidate := base;
  WHILE EXISTS (SELECT 1 FROM public.nicknames WHERE nickname = candidate) LOOP
    n := n + 1;
    candidate := base || n;
  END LOOP;
  RETURN candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.nickname_is_available(p_nickname text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.nickname_is_valid(p_nickname)
    AND NOT EXISTS (SELECT 1 FROM public.nicknames WHERE nickname = p_nickname)
$$;

-- Any profile that gets an auth user also gets that person's nickname
-- (covers every path that creates or links a profile, not just onboarding).
CREATE OR REPLACE FUNCTION public.profiles_ensure_nickname()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.auth_user_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id) THEN
    INSERT INTO public.nicknames (auth_user_id, nickname)
    SELECT u.id, public.suggest_nickname(u.email)
    FROM auth.users u
    WHERE u.id = NEW.auth_user_id
    ON CONFLICT (auth_user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_ensure_nickname ON public.profiles;
CREATE TRIGGER profiles_ensure_nickname
  AFTER INSERT OR UPDATE OF auth_user_id
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_ensure_nickname();

-- Existing accounts: everyone gets a nickname by the same rules, oldest first.
DO $$
DECLARE
  u record;
BEGIN
  FOR u IN
    SELECT id, email FROM auth.users
    WHERE id NOT IN (SELECT auth_user_id FROM public.nicknames)
    ORDER BY created_at
  LOOP
    INSERT INTO public.nicknames (auth_user_id, nickname)
    VALUES (u.id, public.suggest_nickname(u.email));
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.nickname_is_valid(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nickname_is_valid(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.suggest_nickname(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_nickname(text) TO service_role;
REVOKE ALL ON FUNCTION public.nickname_is_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nickname_is_available(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.profiles_ensure_nickname() FROM PUBLIC, anon, authenticated;
