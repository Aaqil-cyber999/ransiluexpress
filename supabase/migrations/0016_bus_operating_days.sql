-- Bus operating days: each bus can be switched on/off per weekday (Mon–Sun).
-- Public trip search hides trips on days the bus is off, and hold_seats rejects them.

ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS operating_days text[] NOT NULL
  DEFAULT ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[];

ALTER TABLE public.buses DROP CONSTRAINT IF EXISTS buses_operating_days_check;
ALTER TABLE public.buses
  ADD CONSTRAINT buses_operating_days_check
  CHECK (operating_days <@ ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[]);

CREATE OR REPLACE FUNCTION public.search_trips(
  p_origin text DEFAULT NULL,
  p_destination text DEFAULT NULL,
  p_date date DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  trip_id uuid,
  route_id uuid,
  origin text,
  destination text,
  distance_km integer,
  estimated_duration_mins integer,
  bus_id uuid,
  bus_name text,
  bus_type text,
  bus_image_url text,
  total_seats integer,
  amenities text[],
  layout_config jsonb,
  departure_time timestamptz,
  arrival_time timestamptz,
  price_lkr integer,
  service_fee_lkr integer,
  hold_duration_seconds integer,
  status text,
  available_seats integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.id AS trip_id,
    r.id AS route_id,
    r.origin,
    r.destination,
    r.distance_km,
    r.estimated_duration_mins,
    b.id AS bus_id,
    b.name AS bus_name,
    b.bus_type,
    COALESCE(b.image_url, '') AS bus_image_url,
    b.total_seats,
    b.amenities,
    b.layout_config,
    t.departure_time,
    t.arrival_time,
    t.price_lkr,
    t.service_fee_lkr,
    t.hold_duration_seconds,
    t.status,
    GREATEST(
      0,
      b.total_seats
      - COALESCE(array_length(t.blocked_seats, 1), 0)
      - (
        SELECT count(*)::integer
        FROM public.seat_reservations sr
        WHERE sr.trip_id = t.id
          AND (
            sr.status = 'confirmed'
            OR (sr.status = 'held' AND sr.expires_at > now())
          )
      )
    ) AS available_seats
  FROM public.trips t
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.status IN ('scheduled', 'boarding')
    AND r.is_active = true
    AND b.is_active = true
    AND t.departure_time > now() - interval '15 minutes'
    AND (ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])[extract(isodow FROM (t.departure_time AT TIME ZONE 'Asia/Colombo'))::int]
        = ANY(COALESCE(b.operating_days, ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[]))
    AND (p_origin IS NULL OR trim(p_origin) = '' OR lower(r.origin) = lower(trim(p_origin)))
    AND (p_destination IS NULL OR trim(p_destination) = '' OR lower(r.destination) = lower(trim(p_destination)))
    AND (p_date IS NULL OR (t.departure_time AT TIME ZONE 'Asia/Colombo')::date = p_date)
  ORDER BY t.departure_time ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 50)
  OFFSET GREATEST(p_offset, 0);
$$;

GRANT EXECUTE ON FUNCTION public.search_trips(text, text, date, integer, integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.hold_seats(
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
  v_trip record;
  v_valid_seats text[];
  v_seat text;
  v_conflict_seats text[] := '{}';
  v_hold_expires timestamptz;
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

  IF p_seat_numbers IS NULL OR array_length(p_seat_numbers, 1) IS NULL OR array_length(p_seat_numbers, 1) = 0 THEN
    RAISE EXCEPTION 'At least one seat must be selected' USING ERRCODE = '22023';
  END IF;

  IF array_length(p_seat_numbers, 1) > 10 THEN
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

  -- Expire stale holds on this trip first
  PERFORM public.expire_stale_holds(p_trip_id);

  -- Release any previous active hold held by THIS session on this trip
  UPDATE public.seat_reservations sr
  SET status = 'released', updated_at = now()
  FROM public.bookings bk
  WHERE sr.booking_id = bk.id
    AND sr.trip_id = p_trip_id
    AND sr.status = 'held'
    AND bk.session_token = p_session_token;

  UPDATE public.bookings
  SET status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = 'Replaced by updated seat selection',
      updated_at = now()
  WHERE trip_id = p_trip_id
    AND session_token = p_session_token
    AND status IN ('selecting', 'held', 'passenger_pending', 'awaiting_payment');

  -- Extract valid seat numbers from bus layout_config
  SELECT array_agg((s ->> 'number')::text)
  INTO v_valid_seats
  FROM jsonb_array_elements(v_trip.layout_config -> 'seats') AS s;

  -- Validate every requested seat
  FOREACH v_seat IN ARRAY p_seat_numbers LOOP
    IF NOT (v_seat = ANY(COALESCE(v_valid_seats, '{}'))) THEN
      RAISE EXCEPTION 'Invalid seat number: %', v_seat USING ERRCODE = '22023';
    END IF;

    IF v_seat = ANY(COALESCE(v_trip.blocked_seats, '{}')) THEN
      v_conflict_seats := array_append(v_conflict_seats, v_seat);
    ELSIF EXISTS (
      SELECT 1 FROM public.seat_reservations sr
      WHERE sr.trip_id = p_trip_id
        AND sr.seat_number = v_seat
        AND sr.status IN ('held', 'confirmed')
    ) THEN
      v_conflict_seats := array_append(v_conflict_seats, v_seat);
    END IF;
  END LOOP;

  IF array_length(v_conflict_seats, 1) > 0 THEN
    RAISE EXCEPTION 'SEAT_UNAVAILABLE:%', array_to_string(v_conflict_seats, ',') USING ERRCODE = 'P0001';
  END IF;

  -- Server-side pricing & hold expiration
  v_seat_count := array_length(p_seat_numbers, 1);
  v_subtotal := v_trip.price_lkr * v_seat_count;
  v_service_fee := v_trip.service_fee_lkr * v_seat_count;
  v_total := v_subtotal + v_service_fee;
  v_hold_expires := now() + make_interval(secs => v_trip.hold_duration_seconds);
  v_booking_ref := 'RE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.bookings (
    booking_ref, trip_id, user_id, session_token,
    boarding_stop, dropping_stop,
    subtotal_lkr, service_fee_lkr, total_amount_lkr,
    status, hold_expires_at
  ) VALUES (
    v_booking_ref, p_trip_id, p_user_id, p_session_token,
    COALESCE(p_boarding_stop, ''), COALESCE(p_dropping_stop, ''),
    v_subtotal, v_service_fee, v_total,
    'held', v_hold_expires
  )
  RETURNING id INTO v_booking_id;

  FOREACH v_seat IN ARRAY p_seat_numbers LOOP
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
      v_pax_name, v_pax_gender, v_trip.price_lkr, v_hold_expires
    );

    v_idx := v_idx + 1;
  END LOOP;

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (v_booking_id, NULL, 'held', p_user_id, 'Seats held for ' || v_trip.hold_duration_seconds || 's');

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_ref', v_booking_ref,
    'trip_id', p_trip_id,
    'seats', p_seat_numbers,
    'subtotal_lkr', v_subtotal,
    'service_fee_lkr', v_service_fee,
    'total_amount_lkr', v_total,
    'hold_expires_at', v_hold_expires,
    'status', 'held'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.hold_seats(uuid, text[], text, uuid, jsonb, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
