-- «Преподаватель»: a seller profile of its own kind, next to «Курсы и коучинг».
--
-- It is a seller profile like any other (profiles.type = 'creator'): products, schedule,
-- materials, students and payments work the same. Only the seller account's mode tells them
-- apart, so texts ("ученик" instead of "покупатель"), the free trial and the profile label can
-- follow it: creator_accounts.account_type = 'tutor'.
--
-- Only widens the allowed values; no existing row is rewritten.

DO $$
DECLARE
  c record;
BEGIN
  -- The original CHECK was created inline, so its name is whatever Postgres gave it.
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.creator_accounts'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%account_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.creator_accounts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.creator_accounts
  ADD CONSTRAINT creator_accounts_account_type_check
  CHECK (account_type IN ('course_creator', 'online_school', 'tutor'));
