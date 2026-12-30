ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS buyer_deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_buyer_first_name text,
  ADD COLUMN IF NOT EXISTS deleted_buyer_last_name text,
  ADD COLUMN IF NOT EXISTS deleted_buyer_nickname text;

ALTER TABLE public.booking_cancellations
  ADD COLUMN IF NOT EXISTS buyer_deleted boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.delete_buyer_profile(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_profile record;
  v_nickname text;
  v_student_name text;
  v_future_booking_ids uuid[] := '{}'::uuid[];
  v_product_ids jsonb := '[]'::jsonb;
  v_sellers jsonb := '[]'::jsonb;
BEGIN
  SELECT p.id, p.auth_user_id, p.type, p.first_name, p.last_name, p.display_name
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_profile.type IS DISTINCT FROM 'buyer' THEN
    RAISE EXCEPTION 'not_buyer_profile' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.product_teachers pt
    WHERE pt.profile_id = p_profile_id
  ) THEN
    RAISE EXCEPTION 'teacher_profile' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.auth_user_id IS NOT NULL THEN
    SELECT n.nickname
    INTO v_nickname
    FROM public.nicknames n
    WHERE n.auth_user_id = v_profile.auth_user_id;
  END IF;

  IF nullif(btrim(v_profile.first_name), '') IS NULL AND nullif(btrim(v_profile.last_name), '') IS NULL THEN
    v_profile.first_name := nullif(split_part(btrim(v_profile.display_name), ' ', 1), '');
    v_profile.last_name := nullif(btrim(substr(btrim(v_profile.display_name), length(v_profile.first_name) + 1)), '');
  END IF;

  v_student_name := coalesce(
    nullif(btrim(v_profile.display_name), ''),
    nullif(btrim(concat_ws(' ', v_profile.first_name, v_profile.last_name)), ''),
    nullif(btrim(v_nickname), ''),
    'Ученик'
  );

  WITH future_lesson_products AS (
    SELECT DISTINCT s.product_id
    FROM public.simple_bookings b
    JOIN public.time_slots ts ON ts.id = b.time_slot_id
    JOIN public.schedules s ON s.id = b.schedule_id
    WHERE coalesce(b.buyer_profile_id, b.simple_user_id) = p_profile_id
      AND (ts.date + ts.start_time) > (v_now AT TIME ZONE INTERVAL '+05:00')
  ),
  affected_products AS (
    SELECT DISTINCT sp.product_id
    FROM public.simple_purchases sp
    WHERE coalesce(sp.buyer_profile_id, sp.simple_user_id) = p_profile_id
      AND sp.status = 'completed'
    UNION
    SELECT DISTINCT sub.product_id
    FROM public.subscriptions sub
    WHERE sub.buyer_profile_id = p_profile_id
    UNION
    SELECT DISTINCT pa.product_id
    FROM public.product_applications pa
    WHERE pa.buyer_profile_id = p_profile_id
      AND pa.status = 'allowed'
    UNION
    SELECT flp.product_id
    FROM future_lesson_products flp
  ),
  seller_products AS (
    SELECT DISTINCT sp.product_id
    FROM public.simple_purchases sp
    WHERE coalesce(sp.buyer_profile_id, sp.simple_user_id) = p_profile_id
      AND sp.status = 'completed'
    UNION
    SELECT DISTINCT sub.product_id
    FROM public.subscriptions sub
    WHERE sub.buyer_profile_id = p_profile_id
    UNION
    SELECT flp.product_id
    FROM future_lesson_products flp
  ),
  seller_rows AS (
    SELECT
      p.creator_account_id,
      array_agg(DISTINCT sp.product_id ORDER BY sp.product_id) AS product_ids,
      bool_or(flp.product_id IS NOT NULL) AS has_future_lessons
    FROM seller_products sp
    JOIN public.products p ON p.id = sp.product_id
    LEFT JOIN future_lesson_products flp ON flp.product_id = sp.product_id
    WHERE p.creator_account_id IS NOT NULL
    GROUP BY p.creator_account_id
  )
  SELECT
    coalesce((SELECT jsonb_agg(ap.product_id ORDER BY ap.product_id) FROM affected_products ap), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'creator_account_id', sr.creator_account_id,
          'product_ids', sr.product_ids,
          'has_future_lessons', sr.has_future_lessons
        )
        ORDER BY sr.creator_account_id
      )
      FROM seller_rows sr
    ), '[]'::jsonb)
  INTO v_product_ids, v_sellers;

  UPDATE public.simple_purchases
  SET
    deleted_buyer_first_name = v_profile.first_name,
    deleted_buyer_last_name = v_profile.last_name,
    deleted_buyer_nickname = v_nickname,
    buyer_deleted_at = v_now,
    status = 'revoked'
  WHERE coalesce(buyer_profile_id, simple_user_id) = p_profile_id
    AND status IN ('completed', 'revoked');

  DELETE FROM public.simple_purchases
  WHERE coalesce(buyer_profile_id, simple_user_id) = p_profile_id
    AND status = 'pending';

  WITH future_bookings AS (
    SELECT
      b.id AS booking_id,
      coalesce(b.buyer_profile_id, b.simple_user_id) AS buyer_id,
      b.schedule_id,
      s.title AS schedule_title,
      s.product_id,
      coalesce(p.title, '') AS product_title,
      ts.date AS slot_date,
      ts.start_time AS slot_time
    FROM public.simple_bookings b
    JOIN public.time_slots ts ON ts.id = b.time_slot_id
    JOIN public.schedules s ON s.id = b.schedule_id
    JOIN public.products p ON p.id = s.product_id
    WHERE coalesce(b.buyer_profile_id, b.simple_user_id) = p_profile_id
      AND (ts.date + ts.start_time) > (v_now AT TIME ZONE INTERVAL '+05:00')
  ),
  inserted_cancellations AS (
    INSERT INTO public.booking_cancellations (
      booking_id,
      user_name,
      simple_user_id,
      product_title,
      product_id,
      schedule_id,
      schedule_title,
      slot_date,
      slot_time,
      cancelled_by,
      cancellation_reasons,
      cancellation_comment,
      buyer_deleted
    )
    SELECT
      fb.booking_id,
      v_student_name,
      fb.buyer_id,
      fb.product_title,
      fb.product_id,
      fb.schedule_id,
      coalesce(fb.schedule_title, ''),
      fb.slot_date,
      fb.slot_time,
      'student',
      '{}'::text[],
      NULL,
      true
    FROM future_bookings fb
    RETURNING booking_id
  )
  SELECT coalesce(array_agg(ic.booking_id), '{}'::uuid[])
  INTO v_future_booking_ids
  FROM inserted_cancellations ic;

  IF cardinality(v_future_booking_ids) > 0 THEN
    DELETE FROM public.reschedule_requests
    WHERE booking_id = ANY(v_future_booking_ids);

    DELETE FROM public.simple_bookings
    WHERE id = ANY(v_future_booking_ids);
  END IF;

  DELETE FROM public.booking_reminders
  WHERE simple_user_id = p_profile_id
    AND target_role = 'student'
    AND sent_at IS NULL;

  DELETE FROM public.creator_sessions
  WHERE profile_id = p_profile_id
     OR creator_name = 'buyer:' || p_profile_id::text;

  DELETE FROM public.push_tokens
  WHERE user_id = p_profile_id;

  DELETE FROM public.notification_preferences
  WHERE user_id = p_profile_id::text;

  DELETE FROM public.material_bookmarks
  WHERE user_type = 'student'
    AND user_ref = p_profile_id::text;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'material_unlocks'
      AND column_name = 'simple_user_id'
  ) THEN
    EXECUTE 'DELETE FROM public.material_unlocks WHERE simple_user_id = $1' USING p_profile_id;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'material_unlocks'
      AND column_name = 'buyer_profile_id'
  ) THEN
    EXECUTE 'DELETE FROM public.material_unlocks WHERE buyer_profile_id = $1' USING p_profile_id;
  END IF;

  DELETE FROM public.profiles
  WHERE id = p_profile_id;

  IF v_profile.auth_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.auth_user_id = v_profile.auth_user_id
  ) THEN
    DELETE FROM public.nicknames
    WHERE auth_user_id = v_profile.auth_user_id;
  END IF;

  RETURN jsonb_build_object(
    'product_ids', v_product_ids,
    'sellers', v_sellers,
    'buyer', jsonb_build_object(
      'first_name', v_profile.first_name,
      'last_name', v_profile.last_name,
      'nickname', v_nickname
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_buyer_profile(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_buyer_profile(uuid) TO service_role;
