-- Nicknames: one per person (auth user), shared by all of their profiles.
-- Rules: a-z 0-9 . _ ; 3–30 chars; "." and "_" not at the start/end and never two in a row;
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
    AND p_nickname !~ '(^[._]|[._]$|[._]{2})'
    AND p_nickname NOT IN ('admin', 'administrator', 'support', 'help', 'dostup', 'moderator', 'root', 'system', 'official', 'staff', 'trydostup', 'security', 'billing')
    -- Swear words: banned as a whole part of the nickname (parts split by ".", "_" and digits).
    AND NOT (regexp_split_to_array(p_nickname, '[._0-9]+') && ARRAY[
      'hui', 'huy', 'xui', 'xuy', 'huesos', 'hueb', 'pizd', 'pizdec', 'ebat', 'eban', 'ebal',
      'ebis', 'yobt', 'yoba', 'blyad', 'blyat', 'blat', 'mudak', 'mudil', 'gandon', 'gondon',
      'pidor', 'pidar', 'pidr', 'zalup', 'dolboeb', 'dolboyeb', 'uebok', 'uebis', 'ublyudok',
      'shlyux', 'shlyuh', 'govno', 'drochil', 'ssuka', 'suchka', 'zhopa', 'jopa', 'mraz', 'suka',
      'suk', 'xer', 'ebu', 'siktir', 'sigtir', 'kotak', 'kotag', 'qotaq', 'kanshyk', 'qanshyq',
      'qansiq', 'jalap', 'zhalap', 'shoshka', 'qotagym', 'kotagym', 'sik', 'sig', 'kot', 'qot',
      'fuck', 'fuk', 'fck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole', 'whore',
      'slut', 'bastard', 'nigger', 'nigga', 'faggot', 'retard', 'rapist', 'hitler', 'nazi', 'porn',
      'sex', 'ass', 'tit', 'tits', 'fag', 'cum', 'anal', 'qotak', 'kotaq', 'siski', 'pizda',
      'pizde', 'ebic', 'blya', 'condom', 'mudac', 'mudack', 'zalupa', 'dollbaeb', 'dollboeb',
      'dolbaeb', 'dolbayeb', 'dollbayeb', 'uebic', 'gavno', 'gavnoed', 'drochill', 'her', 'niger',
      'niga', 'porno', 'cex', 'virgin', 'huilo', 'huila', 'huinya', 'huynya', 'nahui', 'nahuy',
      'pohui', 'pohuy', 'xyi', 'xyu', 'hyi', 'pizdets', 'pizdez', 'pisda', 'pizdabol', 'pzdc',
      'eblan', 'ebanat', 'ebanko', 'zaebal', 'zaebis', 'ueban', 'yeban', 'yebat', 'bliad', 'bljad',
      'blyadina', 'mudila', 'mudlo', 'pidoras', 'pidaras', 'pederast', 'pedik', 'pidrila', 'shluha',
      'shlyuha', 'shalava', 'prostitutka', 'govnyuk', 'syka', 'cyka', 'suchara', 'zopa', 'churka',
      'chernozhopy', 'hach', 'zhid', 'jid', 'hohol', 'katsap', 'kacap', 'sigeyin', 'sigem',
      'sheshen', 'anasyn', 'ananyn', 'amyna', 'amyn', 'amjalap', 'kotakbas', 'qotaqbas', 'fucker',
      'fucking', 'motherfucker', 'bullshit', 'dickhead', 'prick', 'twat', 'wanker', 'boobs', 'boob',
      'penis', 'vagina', 'dildo', 'horny', 'nude', 'nudes', 'xxx', 'milf', 'hentai', 'blowjob',
      'handjob', 'anus', 'pedo', 'pedophile', 'incest', 'rape', 'kkk', 'isis', 'terrorist'
    ]),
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
  base := regexp_replace(base, '([._])[._]+', '\1', 'g');
  base := btrim(base, '._');
  -- ponytail: 25 leaves room for up to 5 digits of suffix
  base := rtrim(left(base, 25), '._');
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
-- A buyer profile without a name starts with the nickname as its name.
CREATE OR REPLACE FUNCTION public.profiles_ensure_nickname()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.auth_user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id) THEN
    INSERT INTO public.nicknames (auth_user_id, nickname)
    SELECT u.id, public.suggest_nickname(u.email)
    FROM auth.users u
    WHERE u.id = NEW.auth_user_id
    ON CONFLICT (auth_user_id) DO NOTHING;
  END IF;
  IF NEW.type = 'buyer' AND btrim(coalesce(NEW.display_name, '')) = '' THEN
    SELECT nickname INTO NEW.display_name FROM public.nicknames WHERE auth_user_id = NEW.auth_user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_ensure_nickname ON public.profiles;
CREATE TRIGGER profiles_ensure_nickname
  BEFORE INSERT OR UPDATE OF auth_user_id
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

  -- Nicknames given under older, looser rules ("_" at the edges, "._") get re-issued.
  FOR u IN
    SELECT n.auth_user_id AS id, au.email
    FROM public.nicknames n
    JOIN auth.users au ON au.id = n.auth_user_id
    WHERE NOT public.nickname_is_valid(n.nickname)
  LOOP
    UPDATE public.nicknames
    SET nickname = public.suggest_nickname(u.email), updated_at = now()
    WHERE auth_user_id = u.id;
  END LOOP;
END $$;

-- Buyer profiles without a real name (empty, or a leaked session string "buyer:<id>") get the nickname.
UPDATE public.profiles p
SET display_name = n.nickname
FROM public.nicknames n
WHERE n.auth_user_id = p.auth_user_id
  AND p.type = 'buyer'
  AND (btrim(coalesce(p.display_name, '')) = '' OR p.display_name LIKE 'buyer:%');

REVOKE ALL ON FUNCTION public.nickname_is_valid(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nickname_is_valid(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.suggest_nickname(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_nickname(text) TO service_role;
REVOKE ALL ON FUNCTION public.nickname_is_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nickname_is_available(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.profiles_ensure_nickname() FROM PUBLIC, anon, authenticated;
