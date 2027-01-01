-- Unified notifications: bell notifications for buyers/sellers/teachers,
-- account-wide push delivery, and removal of reschedule-request notification triggers.
-- Account-wide language is already stored in public.account_languages
-- (see 20261230120000_account_language.sql).

-- 1. Extend app_notifications to support teachers, deep-link URLs, and deduplication keys.
ALTER TABLE public.app_notifications
  ADD COLUMN IF NOT EXISTS teacher_user_id uuid,
  ADD COLUMN IF NOT EXISTS url text,
  ADD COLUMN IF NOT EXISTS event_key text;

ALTER TABLE public.app_notifications
  DROP CONSTRAINT IF EXISTS app_notifications_one_recipient;

ALTER TABLE public.app_notifications
  ADD CONSTRAINT app_notifications_one_recipient CHECK (
    (CASE WHEN buyer_profile_id IS NOT NULL THEN 1 ELSE 0 END) +
    (CASE WHEN creator_account_id IS NOT NULL THEN 1 ELSE 0 END) +
    (CASE WHEN teacher_user_id IS NOT NULL THEN 1 ELSE 0 END) = 1
  );

CREATE INDEX IF NOT EXISTS app_notifications_teacher_idx
  ON public.app_notifications (teacher_user_id, created_at DESC)
  WHERE teacher_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_notifications_event_key_idx
  ON public.app_notifications (event_key)
  WHERE event_key IS NOT NULL;

-- Ensure GRANT + RLS remain strictly locked down (all access goes through edge functions).
REVOKE ALL ON TABLE public.app_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.app_notifications TO service_role;
ALTER TABLE public.app_notifications ENABLE ROW LEVEL SECURITY;

-- 2. Bind push_tokens to the person's account (auth_user_id) so pushes reach every
--    signed-in device across all of their profiles.
ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_push_tokens_auth_user
  ON public.push_tokens (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- Backfill auth_user_id from existing profile / creator account bindings.
UPDATE public.push_tokens pt
SET auth_user_id = p.auth_user_id
FROM public.profiles p
WHERE pt.auth_user_id IS NULL
  AND pt.user_id IS NOT NULL
  AND pt.user_id = p.id
  AND p.auth_user_id IS NOT NULL;

UPDATE public.push_tokens pt
SET auth_user_id = ca.auth_user_id
FROM public.creator_accounts ca
WHERE pt.auth_user_id IS NULL
  AND pt.creator_account_id IS NOT NULL
  AND pt.creator_account_id = ca.id
  AND ca.auth_user_id IS NOT NULL;

-- 3. Remove old reschedule request notification triggers; only actual reschedules notify.
DROP TRIGGER IF EXISTS on_reschedule_request_insert ON public.reschedule_requests;
DROP TRIGGER IF EXISTS on_reschedule_request_update ON public.reschedule_requests;
DROP TRIGGER IF EXISTS trigger_notify_reschedule_request ON public.reschedule_requests;
DROP TRIGGER IF EXISTS trigger_notify_reschedule_response ON public.reschedule_requests;
