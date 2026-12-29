BEGIN;

-- Purchase state and confirmation are managed by trusted Edge Functions only.
ALTER TABLE public.simple_purchases ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.simple_purchases FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.simple_purchases TO service_role;

DO $$
DECLARE
  policy_name text;
BEGIN
  FOR policy_name IN
    SELECT policyname
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'simple_purchases'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.simple_purchases', policy_name);
  END LOOP;
END;
$$;

COMMIT;
