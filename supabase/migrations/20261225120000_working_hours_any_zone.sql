-- The seller's working range is shown on the clock of their own time zone and stored in the
-- platform one (UTC+5). For a seller far to the west it then goes over midnight there
-- (09:00–21:00 in New York is 19:00–07:00), so the end may be earlier than the start.
ALTER TABLE public.schedule_working_hours DROP CONSTRAINT IF EXISTS schedule_working_hours_range;
ALTER TABLE public.schedule_working_hours
  ADD CONSTRAINT schedule_working_hours_range CHECK (work_end <> work_start);
