ALTER TABLE public.creator_sessions
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;

DELETE FROM public.creator_sessions
WHERE profile_id IS NULL AND auth_user_id IS NULL AND creator_name LIKE 'onboarding:%';

ALTER TABLE public.creator_accounts DROP CONSTRAINT IF EXISTS creator_accounts_login_check;
ALTER TABLE public.creator_accounts
  ADD CONSTRAINT creator_accounts_login_check CHECK (login !~ '[:[:space:]]');
