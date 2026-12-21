-- Temporary 60-second seat locks while seats are being selected.
--
-- temp_hold_seats creates or updates the session's active booking on the trip:
--   * first seat pick creates a 'held' booking that expires in 60s
--   * further picks/drops swap the locked seats and refresh the 60s expiry
--   * returning from checkout ("Modify Seats") shrinks the 10-minute hold to 60s
--   * an empty seat list releases the hold
-- Other visitors see these seats as temporarily Held in get_trip_seat_map.

CREATE OR REPLACE FUNCTION public.temp_hold_seats(
  p_trip_id uuid,
  p_seat_numbers text[],
  p_session_token text,
  p_user_id uuid DEFAULT NULL,
  p_passengers jsonb DEFAULT '[]'::jsonb,
  p_boarding_stop text DEFAULT '',
  p_dropping_stop text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := COALESCE(p_user_id, (SELECT auth.uid()));
  v_trip record;
  v_valid_seats text[];
  v_clean text[];
  v_seat text;
  v_conflict_seats text[] := '{}';
  v_hold_seconds constant integer := 60;
  v_expires timestamptz;
  v_existing record;
  v_booking_id uuid;
  v_booking_ref text;
  v_seat_count integer;
  v_subtotal integer;
  v_service_fee integer;
  v_total integer;
  v_pax jsonb;
  v_pax_name text;
  v_pax_gender text;
  v_idx integer := 0;
  v_day_key text;
  v_day_name text;
BEGIN
  IF p_session_token IS NULL OR length(trim(p_session_token)) < 8 THEN
    RAISE EXCEPTION 'Invalid session token' USING ERRCODE = '22023';
  END IF;

  -- Preserve the caller's seat order (passengers are aligned by index) while removing duplicates
  SELECT COALESCE(array_agg(s ORDER BY first_ord), '{}')
  INTO v_clean
  FROM (
    SELECT s, min(ord) AS first_ord
    FROM unnest(COALESCE(p_seat_numbers, '{}'::text[])) WITH ORDINALITY AS t(s, ord)
    WHERE s IS NOT NULL AND trim(s) <> ''
    GROUP BY s
  ) dedup;

  IF array_length(v_clean, 1) > 10 THEN
    RAISE EXCEPTION 'Maximum 10 seats per booking' USING ERRCODE = '22023';
  END IF;

  -- Lock the trip row to serialize concurrent hold attempts on this trip
  SELECT t.*, b.layout_config, b.operating_days
  INTO v_trip
  FROM public.trips t
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.id = p_trip_id
  FOR UPDATE OF t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_trip.status NOT IN ('scheduled', 'boarding') THEN
    RAISE EXCEPTION 'Trip is not open for booking (status: %)', v_trip.status USING ERRCODE = 'P0001';
  END IF;

  IF v_trip.departure_time <= now() THEN
    RAISE EXCEPTION 'Trip has already departed' USING ERRCODE = 'P0001';
  END IF;

  v_day_key := (ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])[extract(isodow FROM (v_trip.departure_time AT TIME ZONE 'Asia/Colombo'))::int];
  IF v_trip.operating_days IS NOT NULL AND NOT (v_day_key = ANY(v_trip.operating_days)) THEN
    v_day_name := trim(to_char(v_trip.departure_time AT TIME ZONE 'Asia/Colombo', 'FMDay'));
    RAISE EXCEPTION 'This bus does not operate on %', v_day_name USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.expire_stale_holds(p_trip_id);

  SELECT b.*
  INTO v_existing
  FROM public.bookings b
  WHERE b.trip_id = p_trip_id
    AND b.session_token = p_session_token
    AND b.status IN ('selecting', 'held', 'passenger_pending', 'awaiting_payment')
  ORDER BY b.created_at DESC
  LIMIT 1
  FOR UPDATE;

  -- Empty selection: release this session's active hold on the trip
  IF COALESCE(array_length(v_clean, 1), 0) = 0 THEN
    IF v_existing.id IS NOT NULL THEN
      UPDATE public.seat_reservations
      SET status = 'released', updated_at = now()
      WHERE booking_id = v_existing.id AND status = 'held';
      UPDATE public.bookings
      SET status = 'cancelled',
          cancelled_at = now(),
          cancellation_reason = 'Seat selection cleared',
          updated_at = now()
      WHERE id = v_existing.id;
      INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
      VALUES (v_existing.id, v_existing.status, 'cancelled', v_uid, 'Seat selection cleared');
    END IF;
    RETURN jsonb_build_object('released', true, 'booking_id', NULL, 'hold_expires_at', NULL);
  END IF;

  SELECT array_agg((s ->> 'number')::text)
  INTO v_valid_seats
  FROM jsonb_array_elements(v_trip.layout_config -> 'seats') AS s;

  FOREACH v_seat IN ARRAY v_clean LOOP
    IF NOT (v_seat = ANY(COALESCE(v_valid_seats, '{}'))) THEN
      RAISE EXCEPTION 'Invalid seat number: %', v_seat USING ERRCODE = '22023';
    END IF;

    IF v_seat = ANY(COALESCE(v_trip.blocked_seats, '{}')) THEN
      v_conflict_seats := array_append(v_conflict_seats, v_seat);
    ELSIF EXISTS (
      SELECT 1
      FROM public.seat_reservations sr
      JOIN public.bookings bk ON bk.id = sr.booking_id
      WHERE sr.trip_id = p_trip_id
        AND sr.seat_number = v_seat
        AND sr.status IN ('held', 'confirmed')
        AND (sr.status = 'confirmed' OR bk.session_token IS DISTINCT FROM p_session_token)
    ) THEN
      v_conflict_seats := array_append(v_conflict_seats, v_seat);
    END IF;
  END LOOP;

  IF array_length(v_conflict_seats, 1) > 0 THEN
    RAISE EXCEPTION 'SEAT_UNAVAILABLE:%', array_to_string(v_conflict_seats, ',') USING ERRCODE = 'P0001';
  END IF;

  v_expires := now() + make_interval(secs => v_hold_seconds);
  v_seat_count := array_length(v_clean, 1);
  v_subtotal := v_trip.price_lkr * v_seat_count;
  v_service_fee := v_trip.service_fee_lkr * v_seat_count;
  v_total := v_subtotal + v_service_fee;

  IF v_existing.id IS NOT NULL THEN
    v_booking_id := v_existing.id;
    v_booking_ref := v_existing.booking_ref;

    UPDATE public.bookings
    SET status = 'held',
        hold_expires_at = v_expires,
        subtotal_lkr = v_subtotal,
        service_fee_lkr = v_service_fee,
        total_amount_lkr = v_total,
        boarding_stop = COALESCE(NULLIF(p_boarding_stop, ''), boarding_stop),
        dropping_stop = COALESCE(NULLIF(p_dropping_stop, ''), dropping_stop),
        updated_at = now()
    WHERE id = v_existing.id;

    UPDATE public.seat_reservations
    SET status = 'released', updated_at = now()
    WHERE booking_id = v_existing.id AND status = 'held';
  ELSE
    v_booking_ref := 'RE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.bookings (
      booking_ref, trip_id, user_id, session_token,
      boarding_stop, dropping_stop,
      subtotal_lkr, service_fee_lkr, total_amount_lkr,
      status, hold_expires_at
    ) VALUES (
      v_booking_ref, p_trip_id, v_uid, p_session_token,
      COALESCE(p_boarding_stop, ''), COALESCE(p_dropping_stop, ''),
      v_subtotal, v_service_fee, v_total,
      'held', v_expires
    )
    RETURNING id INTO v_booking_id;

    INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
    VALUES (v_booking_id, NULL, 'held', v_uid, 'Temporary 60s seat lock');
  END IF;

  FOREACH v_seat IN ARRAY v_clean LOOP
    v_pax := NULL;
    IF jsonb_typeof(p_passengers) = 'array' AND jsonb_array_length(p_passengers) > v_idx THEN
      v_pax := p_passengers -> v_idx;
    END IF;
    v_pax_name := COALESCE(v_pax ->> 'name', '');
    v_pax_gender := NULLIF(lower(COALESCE(v_pax ->> 'gender', '')), '');
    IF v_pax_gender IS NOT NULL AND v_pax_gender NOT IN ('male', 'female') THEN
      RAISE EXCEPTION 'Invalid passenger gender for seat %', v_seat USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.seat_reservations (
      trip_id, booking_id, seat_number, status,
      passenger_name, passenger_gender, price_lkr, expires_at
    ) VALUES (
      p_trip_id, v_booking_id, v_seat, 'held',
      v_pax_name, v_pax_gender, v_trip.price_lkr, v_expires
    );

    v_idx := v_idx + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'released', false,
    'booking_id', v_booking_id,
    'booking_ref', v_booking_ref,
    'trip_id', p_trip_id,
    'seats', v_clean,
    'subtotal_lkr', v_subtotal,
    'service_fee_lkr', v_service_fee,
    'total_amount_lkr', v_total,
    'hold_expires_at', v_expires,
    'status', 'held'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.temp_hold_seats(uuid, text[], text, uuid, jsonb, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
