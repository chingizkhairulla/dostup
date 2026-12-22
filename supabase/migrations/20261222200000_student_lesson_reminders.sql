CREATE OR REPLACE FUNCTION public.rebuild_booking_reminders(p_booking public.simple_bookings)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_slot_datetime TIMESTAMPTZ;
  v_product_title TEXT;
  v_slot_date DATE;
  v_slot_time TIME;
  v_prefs RECORD;
  v_morning_datetime TIMESTAMPTZ;
  v_schedule_teacher_id UUID;
  v_creator_id TEXT;
  v_student_id UUID := COALESCE(p_booking.buyer_profile_id, p_booking.simple_user_id);
BEGIN
  DELETE FROM public.booking_reminders WHERE booking_id = p_booking.id AND sent_at IS NULL;

  SELECT ts.date, ts.start_time, p.title, s.teacher_id, p.creator_id
  INTO v_slot_date, v_slot_time, v_product_title, v_schedule_teacher_id, v_creator_id
  FROM time_slots ts
  JOIN schedules s ON s.id = ts.schedule_id
  JOIN products p ON p.id = s.product_id
  WHERE ts.id = p_booking.time_slot_id;

  v_slot_datetime := ((v_slot_date::TEXT || ' ' || v_slot_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Almaty');

  SELECT
    COALESCE(np.reminder_24h, true) AS reminder_24h,
    COALESCE(np.reminder_morning, false) AS reminder_morning,
    COALESCE(np.morning_time, '08:00'::TIME) AS morning_time,
    COALESCE(np.reminder_2h, true) AS reminder_2h
  INTO v_prefs
  FROM (SELECT 1) AS dummy
  LEFT JOIN notification_preferences np ON np.user_id = v_student_id::text;

  IF v_prefs.reminder_24h AND v_slot_datetime > now() + INTERVAL '24 hours' THEN
    INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
    VALUES (p_booking.id, v_student_id, '24h', v_slot_datetime - INTERVAL '24 hours', v_product_title, v_slot_date, v_slot_time, 'student');
  END IF;

  IF v_prefs.reminder_morning THEN
    v_morning_datetime := ((v_slot_date::TEXT || ' ' || v_prefs.morning_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Almaty');
    IF v_morning_datetime > now() THEN
      INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
      VALUES (p_booking.id, v_student_id, 'morning', v_morning_datetime, v_product_title, v_slot_date, v_slot_time, 'student');
    END IF;
  END IF;

  IF v_prefs.reminder_2h AND v_slot_datetime > now() + INTERVAL '2 hours' THEN
    INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
    VALUES (p_booking.id, v_student_id, '2h', v_slot_datetime - INTERVAL '2 hours', v_product_title, v_slot_date, v_slot_time, 'student');
  END IF;

  IF v_slot_datetime > now() + INTERVAL '24 hours' THEN
    INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
    VALUES (p_booking.id, NULL, '24h', v_slot_datetime - INTERVAL '24 hours', v_product_title, v_slot_date, v_slot_time, 'creator');
  END IF;

  IF v_slot_datetime > now() + INTERVAL '2 hours' THEN
    INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
    VALUES (p_booking.id, NULL, '2h', v_slot_datetime - INTERVAL '2 hours', v_product_title, v_slot_date, v_slot_time, 'creator');
  END IF;

  v_morning_datetime := ((v_slot_date::TEXT || ' 08:00:00')::TIMESTAMP AT TIME ZONE 'Asia/Almaty');
  IF v_morning_datetime > now() THEN
    INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
    VALUES (p_booking.id, NULL, 'morning', v_morning_datetime, v_product_title, v_slot_date, v_slot_time, 'creator');
  END IF;

  IF v_schedule_teacher_id IS NOT NULL THEN
    IF v_slot_datetime > now() + INTERVAL '24 hours' THEN
      INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
      VALUES (p_booking.id, v_schedule_teacher_id, '24h', v_slot_datetime - INTERVAL '24 hours', v_product_title, v_slot_date, v_slot_time, 'teacher');
    END IF;

    IF v_slot_datetime > now() + INTERVAL '2 hours' THEN
      INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
      VALUES (p_booking.id, v_schedule_teacher_id, '2h', v_slot_datetime - INTERVAL '2 hours', v_product_title, v_slot_date, v_slot_time, 'teacher');
    END IF;

    v_morning_datetime := ((v_slot_date::TEXT || ' 08:00:00')::TIMESTAMP AT TIME ZONE 'Asia/Almaty');
    IF v_morning_datetime > now() THEN
      INSERT INTO public.booking_reminders (booking_id, simple_user_id, reminder_type, scheduled_at, product_title, slot_date, slot_time, target_role)
      VALUES (p_booking.id, v_schedule_teacher_id, 'morning', v_morning_datetime, v_product_title, v_slot_date, v_slot_time, 'teacher');
    END IF;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.rebuild_booking_reminders(public.simple_bookings) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_booking_reminders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.rebuild_booking_reminders(NEW);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.move_slot_reminders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.rebuild_booking_reminders(b)
  FROM public.simple_bookings b
  WHERE b.time_slot_id = NEW.id AND b.status = 'confirmed';
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS move_reminders_on_booking ON public.simple_bookings;
CREATE TRIGGER move_reminders_on_booking
AFTER UPDATE OF time_slot_id ON public.simple_bookings
FOR EACH ROW WHEN (OLD.time_slot_id IS DISTINCT FROM NEW.time_slot_id)
EXECUTE FUNCTION public.create_booking_reminders();

DROP TRIGGER IF EXISTS move_reminders_on_slot ON public.time_slots;
CREATE TRIGGER move_reminders_on_slot
AFTER UPDATE OF date, start_time ON public.time_slots
FOR EACH ROW WHEN (OLD.date IS DISTINCT FROM NEW.date OR OLD.start_time IS DISTINCT FROM NEW.start_time)
EXECUTE FUNCTION public.move_slot_reminders();

SELECT public.rebuild_booking_reminders(b)
FROM public.simple_bookings b
JOIN public.time_slots s ON s.id = b.time_slot_id
WHERE b.status = 'confirmed' AND s.date >= current_date;

UPDATE public.booking_reminders
SET sent_at = now()
WHERE target_role = 'student'
  AND sent_at IS NULL
  AND simple_user_id IS NULL
  AND scheduled_at <= now();
