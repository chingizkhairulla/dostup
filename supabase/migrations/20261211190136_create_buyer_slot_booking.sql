CREATE OR REPLACE FUNCTION public.create_buyer_slot_booking(p_buyer_id uuid, p_schedule_id uuid, p_slot_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  chosen public.time_slots%ROWTYPE;
  booking public.simple_bookings%ROWTYPE;
  capacity integer;
BEGIN
  -- Serialize reservations for the same buyer, and capacity checks for the same slot.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('buyer-booking:' || p_buyer_id::text, 0));
  SELECT * INTO chosen FROM public.time_slots WHERE id = p_slot_id AND schedule_id = p_schedule_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'slot_unavailable'); END IF;

  SELECT * INTO booking FROM public.simple_bookings
    WHERE time_slot_id = p_slot_id AND status = 'confirmed'
      AND coalesce(buyer_profile_id, simple_user_id) = p_buyer_id LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('booking', to_jsonb(booking)); END IF;

  IF chosen.is_available IS NOT TRUE OR chosen.date + chosen.start_time <= now() AT TIME ZONE INTERVAL '+05:00' THEN
    RETURN jsonb_build_object('code', 'slot_unavailable');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.simple_bookings b
    JOIN public.time_slots s ON s.id = b.time_slot_id
    WHERE b.status = 'confirmed' AND coalesce(b.buyer_profile_id, b.simple_user_id) = p_buyer_id
      AND s.date BETWEEN chosen.date - 1 AND chosen.date + 1
      AND s.date + s.start_time < chosen.date + chosen.end_time + CASE WHEN chosen.end_time <= chosen.start_time THEN interval '1 day' ELSE interval '0' END
      AND chosen.date + chosen.start_time < s.date + s.end_time + CASE WHEN s.end_time <= s.start_time THEN interval '1 day' ELSE interval '0' END
  ) THEN RETURN jsonb_build_object('code', 'slot_overlap'); END IF;

  SELECT coalesce(chosen.max_participants, CASE WHEN event_type = 'group' THEN max_participants ELSE 1 END, 1)
    INTO capacity FROM public.schedules WHERE id = p_schedule_id;
  IF (SELECT count(*) FROM public.simple_bookings WHERE time_slot_id = p_slot_id AND status = 'confirmed') >= capacity THEN
    RETURN jsonb_build_object('code', 'slot_full');
  END IF;

  INSERT INTO public.simple_bookings (buyer_profile_id, time_slot_id, schedule_id, status)
    VALUES (p_buyer_id, p_slot_id, p_schedule_id, 'confirmed') RETURNING * INTO booking;
  RETURN jsonb_build_object('booking', to_jsonb(booking));
END;
$$;

REVOKE ALL ON FUNCTION public.create_buyer_slot_booking(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_buyer_slot_booking(uuid, uuid, uuid) TO service_role;
