-- One interface language per account (the sign-in identity), shared by all its profiles and devices.
CREATE TABLE IF NOT EXISTS public.account_languages (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('ru', 'kk', 'en')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON TABLE public.account_languages TO service_role;
REVOKE ALL ON TABLE public.account_languages FROM PUBLIC, anon, authenticated;

ALTER TABLE public.account_languages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct access to account languages" ON public.account_languages;
CREATE POLICY "No direct access to account languages"
  ON public.account_languages
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- Pushes are sent in push_tokens.language, so every device of an account carries the account's language.
-- Devices without an account (moderators, old logins) keep the language they registered with.
CREATE OR REPLACE FUNCTION public.push_token_account(p_user_id uuid, p_creator_account_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT p.auth_user_id FROM public.profiles p WHERE p.id = p_user_id),
    (SELECT coalesce(p.auth_user_id, a.auth_user_id)
       FROM public.creator_accounts a
       LEFT JOIN public.profiles p ON p.id = a.profile_id
      WHERE a.id = p_creator_account_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.push_token_take_account_language()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.language := coalesce(
    (SELECT l.language FROM public.account_languages l
      WHERE l.auth_user_id = public.push_token_account(NEW.user_id, NEW.creator_account_id)),
    NEW.language
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS push_token_take_account_language ON public.push_tokens;
CREATE TRIGGER push_token_take_account_language
  BEFORE INSERT ON public.push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.push_token_take_account_language();

CREATE OR REPLACE FUNCTION public.account_language_to_push_tokens()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.push_tokens t
     SET language = NEW.language
   WHERE t.language IS DISTINCT FROM NEW.language
     AND (
       t.user_id IN (SELECT p.id FROM public.profiles p WHERE p.auth_user_id = NEW.auth_user_id)
       OR t.creator_account_id IN (
         SELECT a.id FROM public.creator_accounts a
         LEFT JOIN public.profiles p ON p.id = a.profile_id
         WHERE coalesce(p.auth_user_id, a.auth_user_id) = NEW.auth_user_id
       )
     );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS account_language_to_push_tokens ON public.account_languages;
CREATE TRIGGER account_language_to_push_tokens
  AFTER INSERT OR UPDATE OF language ON public.account_languages
  FOR EACH ROW EXECUTE FUNCTION public.account_language_to_push_tokens();

REVOKE ALL ON FUNCTION public.push_token_account(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_token_take_account_language() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.account_language_to_push_tokens() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_token_account(uuid, uuid) TO service_role;
