-- A teacher's working range from the slot wizard. The "Move lesson" suggestions take the
-- platform's own times from it. One row per teacher: 'creator:<creator_account_id>' for a
-- seller's own schedules, 'profile:<profile_id>' for a teacher's schedules.
-- Only edge functions (service role) read or write it.

CREATE TABLE IF NOT EXISTS public.schedule_working_hours (
  owner_key text PRIMARY KEY,
  work_start time NOT NULL DEFAULT '09:00',
  work_end time NOT NULL DEFAULT '21:00',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT schedule_working_hours_range CHECK (work_end > work_start)
);

REVOKE ALL ON TABLE public.schedule_working_hours FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.schedule_working_hours TO service_role;

ALTER TABLE public.schedule_working_hours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages working hours" ON public.schedule_working_hours;
CREATE POLICY "Service role manages working hours"
  ON public.schedule_working_hours
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
