-- ============================================================================
-- RANSILU EXPRESS — Atomic Concurrency, Search & Booking State Machine RPCs
-- Migration: 0002_rpc_and_concurrency.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXPIRE STALE HOLDS (Backend-controlled, never trusts browser timer)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_stale_holds(p_trip_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_expired_count integer := 0;
  v_booking record;
BEGIN
  -- Mark expired seat_reservations
  WITH expired_res AS (
    UPDATE public.seat_reservations
    SET status = 'expired',
        updated_at = now()
    WHERE status = 'held'
      AND expires_at IS NOT NULL
      AND expires_at <= now()
      AND (p_trip_id IS NULL OR trip_id = p_trip_id)
    RETURNING booking_id
  )
  SELECT count(*)::integer INTO v_expired_count FROM expired_res;

  -- Mark corresponding bookings as expired if they are still in a hold/pending state
  FOR v_booking IN
    UPDATE public.bookings b
    SET status = 'expired',
        updated_at = now()
    WHERE b.status IN ('selecting', 'held', 'passenger_pending', 'awaiting_payment')
      AND b.hold_expires_at IS NOT NULL
      AND b.hold_expires_at <= now()
      AND (p_trip_id IS NULL OR b.trip_id = p_trip_id)
    RETURNING b.id, b.status
  LOOP
    INSERT INTO public.booking_history (booking_id, from_status, to_status, note)
    VALUES (v_booking.id, 'held', 'expired', 'Automatic hold expiration');
  END LOOP;

  RETURN v_expired_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. PUBLIC TRIP SEARCH WITH REAL-TIME AVAILABLE SEAT COUNT (No N+1)
-- ----------------------------------------------------------------------------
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
    AND (p_origin IS NULL OR trim(p_origin) = '' OR lower(r.origin) = lower(trim(p_origin)))
    AND (p_destination IS NULL OR trim(p_destination) = '' OR lower(r.destination) = lower(trim(p_destination)))
    AND (p_date IS NULL OR (t.departure_time AT TIME ZONE 'Asia/Colombo')::date = p_date)
  ORDER BY t.departure_time ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 50)
  OFFSET GREATEST(p_offset, 0);
$$;

GRANT EXECUTE ON FUNCTION public.search_trips(text, text, date, integer, integer) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. PUBLIC SEAT MAP (Zero PII exposed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trip_seat_map(
  p_trip_id uuid,
  p_session_token text DEFAULT NULL
)
RETURNS TABLE (
  seat_number text,
  status text,
  passenger_gender text,
  expires_at timestamptz,
  is_mine boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_layout jsonb;
  v_blocked text[];
  v_uid uuid := (SELECT auth.uid());
BEGIN
  SELECT b.layout_config, t.blocked_seats
  INTO v_layout, v_blocked
  FROM public.trips t
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.id = p_trip_id;

  IF v_layout IS NULL THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  WITH layout_seats AS (
    SELECT (s ->> 'number')::text AS seat_num
    FROM jsonb_array_elements(v_layout -> 'seats') AS s
  ),
  active_res AS (
    SELECT
      sr.seat_number,
      sr.status,
      sr.passenger_gender,
      sr.expires_at,
      bk.session_token,
      bk.user_id
    FROM public.seat_reservations sr
    JOIN public.bookings bk ON bk.id = sr.booking_id
    WHERE sr.trip_id = p_trip_id
      AND (
        sr.status = 'confirmed'
        OR (sr.status = 'held' AND sr.expires_at > now())
      )
  )
  SELECT
    ls.seat_num AS seat_number,
    CASE
      WHEN ls.seat_num = ANY(COALESCE(v_blocked, '{}')) THEN 'blocked'
      WHEN ar.status IS NOT NULL THEN ar.status
      ELSE 'available'
    END AS status,
    ar.passenger_gender,
    ar.expires_at,
    CASE
      WHEN ar.status IS NULL THEN false
      WHEN p_session_token IS NOT NULL AND ar.session_token = p_session_token THEN true
      WHEN v_uid IS NOT NULL AND ar.user_id = v_uid THEN true
      ELSE false
    END AS is_mine
  FROM layout_seats ls
  LEFT JOIN active_res ar ON ar.seat_number = ls.seat_num;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_trip_seat_map(uuid, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. ATOMIC HOLD SEATS (All-or-nothing, Row-locked, Server-priced)
-- ----------------------------------------------------------------------------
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
  SELECT t.*, b.layout_config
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

-- ----------------------------------------------------------------------------
-- 5. CONFIRM BOOKING (Verifies active hold, ownership, passenger info & totals)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_booking(
  p_booking_id uuid,
  p_session_token text,
  p_user_id uuid DEFAULT NULL,
  p_customer_name text DEFAULT '',
  p_customer_phone text DEFAULT '',
  p_customer_email text DEFAULT '',
  p_passengers jsonb DEFAULT '[]'::jsonb,
  p_payment_mode text DEFAULT 'pay_at_boarding'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking record;
  v_trip record;
  v_seat record;
  v_pax jsonb;
  v_pax_name text;
  v_pax_gender text;
  v_seat_count integer := 0;
  v_expected_subtotal integer;
  v_expected_fee integer;
  v_expected_total integer;
  v_next_status text;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  -- Ownership verification
  IF v_booking.session_token <> p_session_token AND (p_user_id IS NULL OR v_booking.user_id <> p_user_id) THEN
    RAISE EXCEPTION 'Unauthorized booking access' USING ERRCODE = '42501';
  END IF;

  -- Idempotent return if already confirmed
  IF v_booking.status = 'confirmed' THEN
    RETURN jsonb_build_object(
      'booking_id', v_booking.id,
      'booking_ref', v_booking.booking_ref,
      'status', 'confirmed',
      'total_amount_lkr', v_booking.total_amount_lkr,
      'confirmed_at', v_booking.confirmed_at
    );
  END IF;

  IF v_booking.status NOT IN ('held', 'passenger_pending', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Booking cannot be confirmed from status: %', v_booking.status USING ERRCODE = 'P0001';
  END IF;

  -- Re-validate hold expiration
  IF v_booking.hold_expires_at IS NOT NULL AND v_booking.hold_expires_at <= now() THEN
    PERFORM public.expire_stale_holds(v_booking.trip_id);
    RAISE EXCEPTION 'HOLD_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = v_booking.trip_id;
  IF v_trip.status NOT IN ('scheduled', 'boarding') OR v_trip.departure_time <= now() THEN
    RAISE EXCEPTION 'Trip is no longer bookable' USING ERRCODE = 'P0001';
  END IF;

  IF length(trim(p_customer_name)) < 2 OR length(trim(p_customer_phone)) < 7 THEN
    RAISE EXCEPTION 'Valid customer name and phone are required' USING ERRCODE = '22023';
  END IF;

  -- Update passenger details on each held seat & validate gender
  FOR v_seat IN
    SELECT * FROM public.seat_reservations
    WHERE booking_id = p_booking_id AND status = 'held'
    FOR UPDATE
  LOOP
    v_seat_count := v_seat_count + 1;
    SELECT elem INTO v_pax
    FROM jsonb_array_elements(p_passengers) AS elem
    WHERE elem ->> 'seat_number' = v_seat.seat_number
    LIMIT 1;

    v_pax_name := COALESCE(NULLIF(trim(v_pax ->> 'name'), ''), trim(p_customer_name));
    v_pax_gender := lower(COALESCE(v_pax ->> 'gender', v_seat.passenger_gender, ''));
    IF v_pax_gender NOT IN ('male', 'female') THEN
      RAISE EXCEPTION 'Gender (male/female) is required for seat %', v_seat.seat_number USING ERRCODE = '22023';
    END IF;

    UPDATE public.seat_reservations
    SET passenger_name = v_pax_name,
        passenger_gender = v_pax_gender,
        status = CASE WHEN p_payment_mode = 'online_pending' THEN 'held' ELSE 'confirmed' END,
        expires_at = CASE WHEN p_payment_mode = 'online_pending' THEN v_booking.hold_expires_at ELSE NULL END,
        updated_at = now()
    WHERE id = v_seat.id;
  END LOOP;

  IF v_seat_count = 0 THEN
    RAISE EXCEPTION 'No active held seats found for this booking' USING ERRCODE = 'P0001';
  END IF;

  -- Recalculate totals from authoritative trip prices
  v_expected_subtotal := v_trip.price_lkr * v_seat_count;
  v_expected_fee := v_trip.service_fee_lkr * v_seat_count;
  v_expected_total := v_expected_subtotal + v_expected_fee;

  v_next_status := CASE WHEN p_payment_mode = 'online_pending' THEN 'awaiting_payment' ELSE 'confirmed' END;

  UPDATE public.bookings
  SET user_id = COALESCE(v_booking.user_id, p_user_id),
      customer_name = trim(p_customer_name),
      customer_phone = trim(p_customer_phone),
      customer_email = trim(COALESCE(p_customer_email, '')),
      subtotal_lkr = v_expected_subtotal,
      service_fee_lkr = v_expected_fee,
      total_amount_lkr = v_expected_total,
      status = v_next_status,
      confirmed_at = CASE WHEN v_next_status = 'confirmed' THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = p_booking_id;

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (p_booking_id, v_booking.status, v_next_status, p_user_id, 'Booking ' || v_next_status || ' (' || p_payment_mode || ')');

  RETURN jsonb_build_object(
    'booking_id', v_booking.id,
    'booking_ref', v_booking.booking_ref,
    'status', v_next_status,
    'subtotal_lkr', v_expected_subtotal,
    'service_fee_lkr', v_expected_fee,
    'total_amount_lkr', v_expected_total,
    'confirmed_at', CASE WHEN v_next_status = 'confirmed' THEN now() ELSE NULL END
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. VERIFY PAYMENT WEBHOOK (Idempotent, Amount & Currency Verified)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_payment_webhook(
  p_booking_id uuid,
  p_provider text,
  p_provider_tx_id text,
  p_idempotency_key text,
  p_amount_lkr integer,
  p_currency text,
  p_payment_status text,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_payment record;
  v_booking record;
BEGIN
  -- Idempotency check
  SELECT * INTO v_existing_payment
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key OR provider_tx_id = p_provider_tx_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'idempotent', true,
      'payment_id', v_existing_payment.id,
      'status', v_existing_payment.status
    );
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF upper(trim(p_currency)) <> 'LKR' THEN
    RAISE EXCEPTION 'Invalid currency: %', p_currency USING ERRCODE = '22023';
  END IF;

  IF p_amount_lkr <> v_booking.total_amount_lkr THEN
    RAISE EXCEPTION 'Amount mismatch: expected %, got %', v_booking.total_amount_lkr, p_amount_lkr USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.payments (
    booking_id, provider, provider_tx_id, idempotency_key,
    amount_lkr, currency, status, raw_payload,
    verified_at
  ) VALUES (
    p_booking_id, p_provider, p_provider_tx_id, p_idempotency_key,
    p_amount_lkr, 'LKR',
    CASE WHEN p_payment_status = 'verified' THEN 'verified' ELSE p_payment_status END,
    p_raw_payload,
    CASE WHEN p_payment_status = 'verified' THEN now() ELSE NULL END
  );

  IF p_payment_status = 'verified' THEN
    IF v_booking.status = 'expired' THEN
      -- Check if seats are still free before late confirmation
      IF EXISTS (
        SELECT 1 FROM public.seat_reservations sr1
        JOIN public.seat_reservations sr2 ON sr1.trip_id = sr2.trip_id AND sr1.seat_number = sr2.seat_number
        WHERE sr1.booking_id = p_booking_id
          AND sr2.booking_id <> p_booking_id
          AND sr2.status IN ('held', 'confirmed')
      ) THEN
        RAISE EXCEPTION 'Payment verified after hold expired and seats were taken' USING ERRCODE = 'P0001';
      END IF;
    END IF;

    UPDATE public.seat_reservations
    SET status = 'confirmed', expires_at = NULL, updated_at = now()
    WHERE booking_id = p_booking_id;

    UPDATE public.bookings
    SET status = 'confirmed', confirmed_at = now(), updated_at = now()
    WHERE id = p_booking_id;

    INSERT INTO public.booking_history (booking_id, from_status, to_status, note)
    VALUES (p_booking_id, v_booking.status, 'confirmed', 'Payment verified via ' || p_provider);
  ELSIF p_payment_status IN ('failed', 'cancelled') THEN
    UPDATE public.seat_reservations
    SET status = 'released', updated_at = now()
    WHERE booking_id = p_booking_id AND status = 'held';

    UPDATE public.bookings
    SET status = p_payment_status, updated_at = now()
    WHERE id = p_booking_id;

    INSERT INTO public.booking_history (booking_id, from_status, to_status, note)
    VALUES (p_booking_id, v_booking.status, p_payment_status, 'Payment ' || p_payment_status);
  END IF;

  RETURN jsonb_build_object(
    'idempotent', false,
    'booking_id', p_booking_id,
    'payment_status', p_payment_status
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. CANCEL BOOKING (Customer own or Admin)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id uuid,
  p_actor_id uuid DEFAULT NULL,
  p_session_token text DEFAULT NULL,
  p_is_admin boolean DEFAULT false,
  p_reason text DEFAULT 'Cancelled by user'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking record;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT p_is_admin THEN
    IF NOT (
      (p_actor_id IS NOT NULL AND v_booking.user_id = p_actor_id)
      OR (p_session_token IS NOT NULL AND v_booking.session_token = p_session_token)
    ) THEN
      RAISE EXCEPTION 'Unauthorized cancellation' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_booking.status IN ('cancelled', 'expired') THEN
    RETURN jsonb_build_object('booking_id', v_booking.id, 'status', v_booking.status);
  END IF;

  UPDATE public.seat_reservations
  SET status = 'cancelled', updated_at = now()
  WHERE booking_id = p_booking_id AND status IN ('held', 'confirmed');

  UPDATE public.bookings
  SET status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = COALESCE(p_reason, ''),
      updated_at = now()
  WHERE id = p_booking_id;

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (p_booking_id, v_booking.status, 'cancelled', p_actor_id, p_reason);

  RETURN jsonb_build_object('booking_id', v_booking.id, 'status', 'cancelled');
END;
$$;

-- Restrict sensitive RPCs strictly to service_role (Edge Functions only)
REVOKE ALL ON FUNCTION public.expire_stale_holds(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_holds(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.hold_seats(uuid, text[], text, uuid, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_seats(uuid, text[], text, uuid, jsonb, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.confirm_booking(uuid, text, uuid, text, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_booking(uuid, text, uuid, text, text, text, jsonb, text) TO service_role;

REVOKE ALL ON FUNCTION public.verify_payment_webhook(uuid, text, text, text, integer, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_webhook(uuid, text, text, text, integer, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.cancel_booking(uuid, uuid, text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, uuid, text, boolean, text) TO service_role;
