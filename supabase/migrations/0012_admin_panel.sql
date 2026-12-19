-- ============================================================================
-- RANSILU EXPRESS — Standalone Admin Panel Backend
-- Migration: 0012_admin_panel.sql
-- Adds: wider bus types, staff permissions, customer blocking, app settings,
--       booking payment method / reschedule tracking, notification metadata,
--       and admin RPCs (dashboard, manual booking, reschedule, payments,
--       customer block, staff management, notifications).
-- ============================================================================

-- 1) Buses: wider bus_type list (AC / Normal etc.) ----------------------------
ALTER TABLE public.buses DROP CONSTRAINT IF EXISTS buses_bus_type_check;
ALTER TABLE public.buses
  ADD CONSTRAINT buses_bus_type_check
  CHECK (bus_type IN ('Super Luxury', 'Luxury', 'Semi-Luxury', 'Express', 'Sleeper', 'AC', 'Normal'));

-- 2) Profiles: blocking + staff permissions ------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_blocked boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS blocked_reason text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS blocked_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3) Bookings: payment method + reschedule tracking ----------------------------
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'pay_at_boarding';
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS rescheduled_from_trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS reschedule_count integer NOT NULL DEFAULT 0;

-- 4) Notifications: type / audience / created_by -------------------------------
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'general';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'customer';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 5) App settings (single row) --------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
INSERT INTO public.app_settings (id, data) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_settings_read ON public.app_settings;
CREATE POLICY app_settings_read ON public.app_settings
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS app_settings_admin_write ON public.app_settings;
CREATE POLICY app_settings_admin_write ON public.app_settings
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
GRANT SELECT ON public.app_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.app_settings TO authenticated;

-- 6) Permission helper -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_has_permission(p_perm text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_blocked = false
      AND (p.role = 'admin' OR (p.role = 'staff' AND COALESCE((p.permissions ->> p_perm)::boolean, false)))
  );
$$;
GRANT EXECUTE ON FUNCTION public.admin_has_permission(text) TO authenticated;

-- 7) Fix manifest ordering for alphanumeric jumper seats (J1, J2 ...) -----------
CREATE OR REPLACE FUNCTION public.admin_get_trip_manifest(p_trip_id uuid)
RETURNS TABLE (
  seat_number text,
  status text,
  passenger_name text,
  passenger_gender text,
  booking_ref text,
  customer_name text,
  customer_phone text,
  booking_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    sr.seat_number,
    sr.status,
    sr.passenger_name,
    sr.passenger_gender,
    b.booking_ref,
    b.customer_name,
    b.customer_phone,
    b.status AS booking_status
  FROM public.seat_reservations sr
  JOIN public.bookings b ON b.id = sr.booking_id
  WHERE sr.trip_id = p_trip_id
    AND sr.status IN ('held', 'confirmed')
    AND (sr.status = 'confirmed' OR sr.expires_at > now())
  ORDER BY CASE WHEN sr.seat_number ~ '^[0-9]+$' THEN sr.seat_number::integer ELSE 9999 END, sr.seat_number;
END;
$$;

-- 8) Admin dashboard (metrics + recent lists + 14-day chart) -------------------
CREATE OR REPLACE FUNCTION public.admin_get_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day_start timestamptz := (date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo');
  v_total_bookings integer;
  v_today_bookings integer;
  v_upcoming_journeys integer;
  v_cancelled integer;
  v_confirmed_seats integer;
  v_held_seats integer;
  v_blocked_seats integer;
  v_capacity integer;
  v_available integer;
  v_total_revenue bigint;
  v_pending_count integer;
  v_pending_amount bigint;
  v_failed_payments integer;
  v_recent_bookings jsonb;
  v_upcoming_departures jsonb;
  v_recent_cancellations jsonb;
  v_chart jsonb;
  v_notifications jsonb;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.expire_stale_holds(NULL);

  SELECT count(*), count(*) FILTER (WHERE created_at >= v_day_start)
    INTO v_total_bookings, v_today_bookings
  FROM public.bookings;

  SELECT count(*) INTO v_cancelled FROM public.bookings WHERE status = 'cancelled';

  SELECT count(*) INTO v_upcoming_journeys
  FROM public.trips
  WHERE status IN ('scheduled', 'boarding') AND departure_time > now();

  SELECT COALESCE(sum(b.total_seats), 0),
         COALESCE(sum(COALESCE(array_length(t.blocked_seats, 1), 0)), 0)
    INTO v_capacity, v_blocked_seats
  FROM public.trips t
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.status IN ('scheduled', 'boarding') AND t.departure_time > now();

  SELECT count(*) FILTER (WHERE sr.status = 'confirmed'),
         count(*) FILTER (WHERE sr.status = 'held' AND sr.expires_at > now())
    INTO v_confirmed_seats, v_held_seats
  FROM public.seat_reservations sr
  JOIN public.trips t ON t.id = sr.trip_id
  WHERE t.status IN ('scheduled', 'boarding') AND t.departure_time > now()
    AND (sr.status = 'confirmed' OR (sr.status = 'held' AND sr.expires_at > now()));

  v_available := GREATEST(0, v_capacity - v_blocked_seats - v_confirmed_seats - v_held_seats);

  SELECT COALESCE(sum(amount_lkr), 0) INTO v_total_revenue
  FROM public.payments WHERE status = 'verified';

  SELECT count(*), COALESCE(sum(b.total_amount_lkr), 0)
    INTO v_pending_count, v_pending_amount
  FROM public.bookings b
  WHERE b.status IN ('confirmed', 'awaiting_payment', 'payment_verifying')
    AND NOT EXISTS (
      SELECT 1 FROM public.payments p WHERE p.booking_id = b.id AND p.status = 'verified'
    );

  SELECT count(*) INTO v_failed_payments FROM public.payments WHERE status = 'failed';

  SELECT COALESCE(jsonb_agg(x ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_recent_bookings FROM (
    SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone, b.status, b.total_amount_lkr, b.created_at,
           b.trip_id, b.payment_method, r.origin, r.destination, t.departure_time,
           EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id = b.id AND p.status = 'verified') AS paid,
           COALESCE((SELECT jsonb_agg(sr.seat_number ORDER BY sr.seat_number) FROM public.seat_reservations sr WHERE sr.booking_id = b.id AND sr.status IN ('confirmed','held')), '[]'::jsonb) AS seats
    FROM public.bookings b
    JOIN public.trips t ON t.id = b.trip_id
    JOIN public.routes r ON r.id = t.route_id
    ORDER BY b.created_at DESC
    LIMIT 8
  ) x;

  SELECT COALESCE(jsonb_agg(x ORDER BY x.departure_time ASC), '[]'::jsonb) INTO v_upcoming_departures FROM (
    SELECT t.id, t.departure_time, t.price_lkr, t.status, r.origin, r.destination,
           b.name AS bus_name, b.registration_number, b.total_seats,
           GREATEST(0, b.total_seats - COALESCE(array_length(t.blocked_seats, 1), 0) - (
             SELECT count(*)::integer FROM public.seat_reservations sr
             WHERE sr.trip_id = t.id AND (sr.status = 'confirmed' OR (sr.status = 'held' AND sr.expires_at > now()))
           )) AS available_seats
    FROM public.trips t
    JOIN public.routes r ON r.id = t.route_id
    JOIN public.buses b ON b.id = t.bus_id
    WHERE t.status IN ('scheduled', 'boarding') AND t.departure_time > now()
    ORDER BY t.departure_time ASC
    LIMIT 6
  ) x;

  SELECT COALESCE(jsonb_agg(x ORDER BY x.cancelled_at DESC NULLS LAST), '[]'::jsonb) INTO v_recent_cancellations FROM (
    SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone, b.total_amount_lkr, b.cancelled_at, b.cancellation_reason,
           r.origin, r.destination, t.departure_time
    FROM public.bookings b
    JOIN public.trips t ON t.id = b.trip_id
    JOIN public.routes r ON r.id = t.route_id
    WHERE b.status = 'cancelled'
    ORDER BY b.cancelled_at DESC NULLS LAST
    LIMIT 6
  ) x;

  WITH days AS (
    SELECT generate_series(
      (now() AT TIME ZONE 'Asia/Colombo')::date - 13,
      (now() AT TIME ZONE 'Asia/Colombo')::date,
      interval '1 day'
    )::date AS d
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'date', to_char(days.d, 'YYYY-MM-DD'),
      'bookings', COALESCE(bc.cnt, 0),
      'revenue', COALESCE(rv.sum, 0)
    ) ORDER BY days.d), '[]'::jsonb)
  INTO v_chart
  FROM days
  LEFT JOIN (
    SELECT (created_at AT TIME ZONE 'Asia/Colombo')::date AS d, count(*)::integer AS cnt
    FROM public.bookings GROUP BY 1
  ) bc ON bc.d = days.d
  LEFT JOIN (
    SELECT (COALESCE(verified_at, created_at) AT TIME ZONE 'Asia/Colombo')::date AS d, sum(amount_lkr) AS sum
    FROM public.payments WHERE status = 'verified' GROUP BY 1
  ) rv ON rv.d = days.d;

  SELECT COALESCE(jsonb_agg(x ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_notifications FROM (
    SELECT n.id, n.channel, n.type, n.audience, n.subject, n.body, n.recipient, n.status, n.created_at
    FROM public.notifications n
    ORDER BY n.created_at DESC
    LIMIT 8
  ) x;

  RETURN jsonb_build_object(
    'total_bookings', v_total_bookings,
    'todays_bookings', v_today_bookings,
    'upcoming_journeys', v_upcoming_journeys,
    'available_seats', v_available,
    'occupied_seats', v_confirmed_seats,
    'held_seats', v_held_seats,
    'cancelled_bookings', v_cancelled,
    'total_revenue_lkr', v_total_revenue,
    'pending_payments_count', v_pending_count,
    'pending_payments_amount_lkr', v_pending_amount,
    'failed_payments', v_failed_payments,
    'recent_bookings', v_recent_bookings,
    'upcoming_departures', v_upcoming_departures,
    'recent_cancellations', v_recent_cancellations,
    'chart', v_chart,
    'notifications', v_notifications
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard() TO authenticated;

-- 9) Admin cancel booking -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_cancel_booking(p_booking_id uuid, p_reason text DEFAULT 'Cancelled by operator')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking record;
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_booking.status IN ('cancelled', 'expired') THEN
    RETURN jsonb_build_object('booking_id', v_booking.id, 'booking_ref', v_booking.booking_ref, 'status', v_booking.status, 'already', true);
  END IF;

  UPDATE public.seat_reservations SET status = 'cancelled', updated_at = now()
  WHERE booking_id = p_booking_id AND status IN ('held', 'confirmed');

  UPDATE public.bookings
  SET status = 'cancelled', cancelled_at = now(), cancellation_reason = COALESCE(p_reason, ''), updated_at = now()
  WHERE id = p_booking_id;

  UPDATE public.payments SET status = 'cancelled', updated_at = now()
  WHERE booking_id = p_booking_id AND status = 'pending';

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (p_booking_id, v_booking.status, 'cancelled', v_actor, COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by operator'));

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'booking.cancelled', 'booking', p_booking_id::text,
    jsonb_build_object('booking_ref', v_booking.booking_ref, 'reason', p_reason));

  INSERT INTO public.notifications (user_id, booking_id, channel, recipient, subject, body, status, type, audience, created_by)
  VALUES (v_booking.user_id, p_booking_id, 'in_app',
    COALESCE(NULLIF(v_booking.customer_email, ''), NULLIF(v_booking.customer_phone, ''), 'customer'),
    'Booking cancelled',
    'Your booking ' || v_booking.booking_ref || ' has been cancelled. Reason: ' || COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by operator'),
    'sent', 'cancellation', 'customer', v_actor);

  IF EXISTS (SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified') THEN
    INSERT INTO public.notifications (channel, recipient, subject, body, status, type, audience, created_by)
    VALUES ('in_app', 'admin', 'Refund required',
      'Booking ' || v_booking.booking_ref || ' was cancelled after payment. Please process the refund.',
      'sent', 'payment', 'admins', v_actor);
  END IF;

  RETURN jsonb_build_object('booking_id', v_booking.id, 'booking_ref', v_booking.booking_ref, 'status', 'cancelled', 'already', false);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_cancel_booking(uuid, text) TO authenticated;

-- 10) Admin manual booking (walk-in / phone) -----------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_manual_booking(
  p_trip_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text DEFAULT '',
  p_passengers jsonb DEFAULT '[]'::jsonb,
  p_payment_method text DEFAULT 'cash',
  p_paid boolean DEFAULT true,
  p_payment_ref text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_trip record;
  v_bus record;
  v_pax jsonb;
  v_seat text;
  v_seats text[] := ARRAY[]::text[];
  v_count integer := 0;
  v_booking_id uuid;
  v_ref text;
  v_subtotal integer;
  v_fee integer;
  v_total integer;
  v_user_id uuid;
  v_method text := COALESCE(NULLIF(trim(p_payment_method), ''), 'cash');
  v_pay_ref text := NULLIF(trim(COALESCE(p_payment_ref, '')), '');
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_customer_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Customer name is required' USING ERRCODE = '22023';
  END IF;
  IF length(trim(COALESCE(p_customer_phone, ''))) < 7 THEN
    RAISE EXCEPTION 'Customer phone is required' USING ERRCODE = '22023';
  END IF;
  IF p_passengers IS NULL OR jsonb_typeof(p_passengers) <> 'array' OR jsonb_array_length(p_passengers) = 0 THEN
    RAISE EXCEPTION 'At least one passenger/seat is required' USING ERRCODE = '22023';
  END IF;
  IF v_pay_ref IS NOT NULL AND EXISTS (SELECT 1 FROM public.payments WHERE provider_tx_id = v_pay_ref) THEN
    RAISE EXCEPTION 'Payment reference % is already in use', v_pay_ref USING ERRCODE = '23505';
  END IF;

  PERFORM public.expire_stale_holds(p_trip_id);

  SELECT t.*, r.origin, r.destination INTO v_trip
  FROM public.trips t JOIN public.routes r ON r.id = t.route_id
  WHERE t.id = p_trip_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_trip.status NOT IN ('scheduled', 'boarding') OR v_trip.departure_time <= now() THEN
    RAISE EXCEPTION 'Trip is not open for booking' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_bus FROM public.buses WHERE id = v_trip.bus_id;

  FOR v_pax IN SELECT value FROM jsonb_array_elements(p_passengers) LOOP
    v_seat := trim(COALESCE(v_pax ->> 'seat_number', ''));
    IF v_seat = '' THEN
      RAISE EXCEPTION 'Seat number missing' USING ERRCODE = '22023';
    END IF;
    IF v_seat = ANY(v_seats) THEN
      RAISE EXCEPTION 'Duplicate seat % in request', v_seat USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_bus.layout_config -> 'seats') s WHERE s ->> 'number' = v_seat) THEN
      RAISE EXCEPTION 'Seat % does not exist on this bus', v_seat USING ERRCODE = '22023';
    END IF;
    IF v_seat = ANY(COALESCE(v_trip.blocked_seats, ARRAY[]::text[])) THEN
      RAISE EXCEPTION 'Seat % is blocked on this trip', v_seat USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.seat_reservations sr
      WHERE sr.trip_id = p_trip_id AND sr.seat_number = v_seat
        AND (sr.status = 'confirmed' OR (sr.status = 'held' AND sr.expires_at > now()))
    ) THEN
      RAISE EXCEPTION 'Seat % is already taken', v_seat USING ERRCODE = 'P0001';
    END IF;
    v_seats := array_append(v_seats, v_seat);
    v_count := v_count + 1;
  END LOOP;

  v_subtotal := v_trip.price_lkr * v_count;
  v_fee := v_trip.service_fee_lkr * v_count;
  v_total := v_subtotal + v_fee;
  v_ref := 'RE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  IF trim(COALESCE(p_customer_email, '')) <> '' THEN
    SELECT id INTO v_user_id FROM public.profiles
    WHERE lower(email) = lower(trim(p_customer_email)) LIMIT 1;
  END IF;

  INSERT INTO public.bookings (
    booking_ref, trip_id, user_id, session_token, customer_name, customer_phone, customer_email,
    subtotal_lkr, service_fee_lkr, total_amount_lkr, status, confirmed_at, payment_method
  ) VALUES (
    v_ref, p_trip_id, v_user_id, 'admin-' || replace(gen_random_uuid()::text, '-', ''),
    trim(p_customer_name), trim(p_customer_phone), trim(COALESCE(p_customer_email, '')),
    v_subtotal, v_fee, v_total, 'confirmed', now(), v_method
  ) RETURNING id INTO v_booking_id;

  FOR v_pax IN SELECT value FROM jsonb_array_elements(p_passengers) LOOP
    INSERT INTO public.seat_reservations (trip_id, booking_id, seat_number, status, passenger_name, passenger_gender, price_lkr)
    VALUES (
      p_trip_id, v_booking_id, trim(v_pax ->> 'seat_number'), 'confirmed',
      COALESCE(NULLIF(trim(v_pax ->> 'name'), ''), trim(p_customer_name)),
      CASE WHEN lower(COALESCE(v_pax ->> 'gender', '')) IN ('male', 'female') THEN lower(v_pax ->> 'gender') ELSE NULL END,
      v_trip.price_lkr
    );
  END LOOP;

  IF p_paid THEN
    INSERT INTO public.payments (booking_id, provider, provider_tx_id, idempotency_key, amount_lkr, currency, status, verified_at, raw_payload)
    VALUES (v_booking_id, v_method, v_pay_ref, 'manual:' || v_ref, v_total, 'LKR', 'verified', now(),
      jsonb_build_object('manual', true, 'recorded_by', v_actor));
  ELSE
    INSERT INTO public.payments (booking_id, provider, idempotency_key, amount_lkr, currency, status, raw_payload)
    VALUES (v_booking_id, v_method, 'manual:' || v_ref, v_total, 'LKR', 'pending',
      jsonb_build_object('manual', true, 'recorded_by', v_actor));
  END IF;

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (v_booking_id, NULL, 'confirmed', v_actor,
    'Manual booking created by operator (' || v_method || ', ' || CASE WHEN p_paid THEN 'paid' ELSE 'unpaid' END || ')');

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'booking.created_manual', 'booking', v_booking_id::text,
    jsonb_build_object('booking_ref', v_ref, 'seats', v_seats, 'total', v_total, 'paid', p_paid));

  INSERT INTO public.notifications (user_id, booking_id, channel, recipient, subject, body, status, type, audience, created_by)
  VALUES (v_user_id, v_booking_id, 'in_app',
    COALESCE(NULLIF(trim(p_customer_email), ''), trim(p_customer_phone)),
    'Booking confirmed',
    'Your booking ' || v_ref || ' (' || v_trip.origin || ' → ' || v_trip.destination || ') is confirmed. Seats: ' || array_to_string(v_seats, ', '),
    'sent', 'booking', 'customer', v_actor);

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_ref', v_ref,
    'status', 'confirmed',
    'total_amount_lkr', v_total,
    'seats', to_jsonb(v_seats)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_create_manual_booking(uuid, text, text, text, jsonb, text, boolean, text) TO authenticated;

-- 11) Admin reschedule booking ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reschedule_booking(p_booking_id uuid, p_new_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_booking record;
  v_old_trip record;
  v_new_trip record;
  v_new_bus record;
  v_seat text;
  v_count integer := 0;
  v_subtotal integer;
  v_fee integer;
  v_total integer;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_booking.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed bookings can be rescheduled' USING ERRCODE = 'P0001';
  END IF;
  IF v_booking.trip_id = p_new_trip_id THEN
    RAISE EXCEPTION 'Booking is already on this trip' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_old_trip FROM public.trips WHERE id = v_booking.trip_id;
  PERFORM public.expire_stale_holds(p_new_trip_id);
  SELECT * INTO v_new_trip FROM public.trips WHERE id = p_new_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'New trip not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_new_trip.status NOT IN ('scheduled', 'boarding') OR v_new_trip.departure_time <= now() THEN
    RAISE EXCEPTION 'New trip is not open for booking' USING ERRCODE = 'P0001';
  END IF;
  IF v_new_trip.route_id <> v_old_trip.route_id THEN
    RAISE EXCEPTION 'Bookings can only be rescheduled to another trip on the same route' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_new_bus FROM public.buses WHERE id = v_new_trip.bus_id;
  SELECT count(*) INTO v_count FROM public.seat_reservations WHERE booking_id = p_booking_id AND status IN ('held', 'confirmed');
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Booking has no active seats' USING ERRCODE = 'P0001';
  END IF;

  FOR v_seat IN SELECT seat_number FROM public.seat_reservations WHERE booking_id = p_booking_id AND status IN ('held', 'confirmed') LOOP
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_new_bus.layout_config -> 'seats') s WHERE s ->> 'number' = v_seat) THEN
      RAISE EXCEPTION 'Seat % does not exist on the selected bus', v_seat USING ERRCODE = '22023';
    END IF;
    IF v_seat = ANY(COALESCE(v_new_trip.blocked_seats, ARRAY[]::text[])) THEN
      RAISE EXCEPTION 'Seat % is blocked on the selected trip', v_seat USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.seat_reservations sr
      WHERE sr.trip_id = p_new_trip_id AND sr.seat_number = v_seat AND sr.booking_id <> p_booking_id
        AND (sr.status = 'confirmed' OR (sr.status = 'held' AND sr.expires_at > now()))
    ) THEN
      RAISE EXCEPTION 'Seat % is already taken on the selected trip', v_seat USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  UPDATE public.seat_reservations
  SET trip_id = p_new_trip_id, price_lkr = v_new_trip.price_lkr, updated_at = now()
  WHERE booking_id = p_booking_id AND status IN ('held', 'confirmed');

  v_subtotal := v_new_trip.price_lkr * v_count;
  v_fee := v_new_trip.service_fee_lkr * v_count;
  v_total := v_subtotal + v_fee;

  UPDATE public.bookings
  SET trip_id = p_new_trip_id,
      rescheduled_from_trip_id = COALESCE(rescheduled_from_trip_id, v_booking.trip_id),
      reschedule_count = reschedule_count + 1,
      subtotal_lkr = v_subtotal,
      service_fee_lkr = v_fee,
      total_amount_lkr = v_total,
      updated_at = now()
  WHERE id = p_booking_id;

  UPDATE public.payments SET amount_lkr = v_total, updated_at = now()
  WHERE booking_id = p_booking_id AND status = 'pending';

  INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
  VALUES (p_booking_id, 'confirmed', 'confirmed', v_actor, 'Rescheduled to trip ' || p_new_trip_id::text);

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'booking.rescheduled', 'booking', p_booking_id::text,
    jsonb_build_object('booking_ref', v_booking.booking_ref, 'from_trip', v_booking.trip_id, 'to_trip', p_new_trip_id));

  INSERT INTO public.notifications (user_id, booking_id, channel, recipient, subject, body, status, type, audience, created_by)
  VALUES (v_booking.user_id, p_booking_id, 'in_app',
    COALESCE(NULLIF(v_booking.customer_email, ''), NULLIF(v_booking.customer_phone, ''), 'customer'),
    'Booking rescheduled',
    'Your booking ' || v_booking.booking_ref || ' has been moved to ' || to_char(v_new_trip.departure_time AT TIME ZONE 'Asia/Colombo', 'DD Mon YYYY HH24:MI') || '.',
    'sent', 'trip_change', 'customer', v_actor);

  RETURN jsonb_build_object('booking_id', p_booking_id, 'booking_ref', v_booking.booking_ref, 'trip_id', p_new_trip_id, 'total_amount_lkr', v_total);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_reschedule_booking(uuid, uuid) TO authenticated;

-- 12) Admin record / refund payment ---------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_payment(
  p_booking_id uuid,
  p_provider text DEFAULT 'cash',
  p_status text DEFAULT 'verified',
  p_amount_lkr integer DEFAULT NULL,
  p_reference text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_booking record;
  v_payment record;
  v_has_payment boolean := false;
  v_amount integer;
  v_provider text := COALESCE(NULLIF(trim(p_provider), ''), 'cash');
  v_ref text := NULLIF(trim(COALESCE(p_reference, '')), '');
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('verified', 'pending', 'refunded', 'failed') THEN
    RAISE EXCEPTION 'Invalid payment status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  v_amount := COALESCE(p_amount_lkr, v_booking.total_amount_lkr);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid amount' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'verified' THEN
    IF v_amount <> v_booking.total_amount_lkr THEN
      RAISE EXCEPTION 'Amount must equal booking total (%)', v_booking.total_amount_lkr USING ERRCODE = '22023';
    END IF;
    IF v_booking.status IN ('cancelled', 'expired') THEN
      RAISE EXCEPTION 'Cannot record a payment on a % booking', v_booking.status USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_payment FROM public.payments
    WHERE booking_id = p_booking_id ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    v_has_payment := FOUND;

    IF v_has_payment AND v_payment.status = 'verified' THEN
      RETURN jsonb_build_object('already_paid', true, 'payment_id', v_payment.id, 'status', 'verified');
    END IF;
    IF v_ref IS NOT NULL AND EXISTS (SELECT 1 FROM public.payments WHERE provider_tx_id = v_ref AND booking_id <> p_booking_id) THEN
      RAISE EXCEPTION 'Payment reference % is already used by another booking', v_ref USING ERRCODE = '23505';
    END IF;

    IF v_has_payment THEN
      UPDATE public.payments
      SET status = 'verified', provider = v_provider,
          provider_tx_id = COALESCE(v_ref, provider_tx_id),
          amount_lkr = v_amount, verified_at = now(), updated_at = now(),
          raw_payload = raw_payload || jsonb_build_object('recorded_by', v_actor)
      WHERE id = v_payment.id
      RETURNING * INTO v_payment;
    ELSE
      INSERT INTO public.payments (booking_id, provider, provider_tx_id, idempotency_key, amount_lkr, currency, status, verified_at, raw_payload)
      VALUES (p_booking_id, v_provider, v_ref, 'admin:' || p_booking_id::text, v_amount, 'LKR', 'verified', now(),
        jsonb_build_object('recorded_by', v_actor))
      RETURNING * INTO v_payment;
    END IF;

    UPDATE public.seat_reservations SET status = 'confirmed', expires_at = NULL, updated_at = now()
    WHERE booking_id = p_booking_id AND status = 'held';
    IF v_booking.status IN ('held', 'passenger_pending', 'awaiting_payment', 'payment_verifying', 'failed') THEN
      UPDATE public.bookings
      SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, now()), updated_at = now()
      WHERE id = p_booking_id;
    END IF;

    INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
    VALUES (p_booking_id, v_booking.status, 'confirmed', v_actor,
      'Payment recorded (' || v_provider || COALESCE(' · ' || v_ref, '') || ')');
  ELSIF p_status = 'refunded' THEN
    SELECT * INTO v_payment FROM public.payments
    WHERE booking_id = p_booking_id AND status = 'verified'
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No verified payment found to refund' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.payments
    SET status = 'refunded', updated_at = now(),
        raw_payload = raw_payload || jsonb_build_object('refunded_by', v_actor, 'refunded_at', now(), 'refund_note', COALESCE(p_reference, ''))
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;

    INSERT INTO public.booking_history (booking_id, from_status, to_status, actor_id, note)
    VALUES (p_booking_id, v_booking.status, v_booking.status, v_actor, 'Payment refunded');
  ELSE
    SELECT * INTO v_payment FROM public.payments
    WHERE booking_id = p_booking_id AND status IN ('pending', 'failed')
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    v_has_payment := FOUND;
    IF v_has_payment THEN
      UPDATE public.payments SET status = p_status, provider = v_provider, updated_at = now()
      WHERE id = v_payment.id RETURNING * INTO v_payment;
    ELSE
      INSERT INTO public.payments (booking_id, provider, idempotency_key, amount_lkr, currency, status, raw_payload)
      VALUES (p_booking_id, v_provider, 'admin-pending:' || p_booking_id::text, v_amount, 'LKR', p_status,
        jsonb_build_object('recorded_by', v_actor))
      RETURNING * INTO v_payment;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'payment.' || p_status, 'payment', v_payment.id::text,
    jsonb_build_object('booking_ref', v_booking.booking_ref, 'amount', v_amount, 'provider', v_provider, 'reference', v_ref));

  RETURN jsonb_build_object('payment_id', v_payment.id, 'status', v_payment.status, 'amount_lkr', v_payment.amount_lkr, 'provider', v_payment.provider);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_record_payment(uuid, text, text, integer, text) TO authenticated;

-- 13) Block / unblock customer ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_block_customer(p_user_id uuid, p_blocked boolean, p_reason text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_profile record;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'You cannot block your own account' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_profile.role IN ('admin', 'staff') AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can block staff accounts' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET is_blocked = p_blocked,
      blocked_reason = CASE WHEN p_blocked THEN COALESCE(p_reason, '') ELSE '' END,
      blocked_at = CASE WHEN p_blocked THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_blocked THEN 'customer.blocked' ELSE 'customer.unblocked' END, 'customer', p_user_id::text,
    jsonb_build_object('email', v_profile.email, 'reason', p_reason));

  RETURN jsonb_build_object('id', p_user_id, 'is_blocked', p_blocked);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_block_customer(uuid, boolean, text) TO authenticated;

-- 14) Create / update staff account (admin only) --------------------------------
CREATE OR REPLACE FUNCTION public.admin_save_staff(
  p_id uuid DEFAULT NULL,
  p_email text DEFAULT '',
  p_password text DEFAULT NULL,
  p_full_name text DEFAULT '',
  p_phone text DEFAULT '',
  p_role text DEFAULT 'staff',
  p_permissions jsonb DEFAULT '{}'::jsonb,
  p_is_blocked boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_uid uuid := p_id;
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_profile record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('staff', 'admin', 'customer') THEN
    RAISE EXCEPTION 'Invalid role' USING ERRCODE = '22023';
  END IF;

  IF v_uid IS NULL THEN
    IF v_email = '' OR position('@' in v_email) = 0 THEN
      RAISE EXCEPTION 'A valid email is required' USING ERRCODE = '22023';
    END IF;
    IF p_password IS NULL OR length(p_password) < 6 THEN
      RAISE EXCEPTION 'Password must be at least 6 characters' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
      RAISE EXCEPTION 'An account with this email already exists' USING ERRCODE = '23505';
    END IF;

    v_uid := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      is_sso_user, is_anonymous
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', COALESCE(p_full_name, ''), 'phone', COALESCE(p_phone, '')),
      now(), now(), '', '', '', '', false, false
    );
    INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
      'email', now(), now(), now());
  ELSE
    IF v_uid = v_actor AND p_role <> 'admin' THEN
      RAISE EXCEPTION 'You cannot remove your own admin role' USING ERRCODE = '22023';
    END IF;
    IF p_password IS NOT NULL AND length(p_password) > 0 THEN
      IF length(p_password) < 6 THEN
        RAISE EXCEPTION 'Password must be at least 6 characters' USING ERRCODE = '22023';
      END IF;
      UPDATE auth.users
      SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
      WHERE id = v_uid;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone, role, permissions, is_blocked)
  VALUES (v_uid, COALESCE(p_full_name, ''), v_email, COALESCE(p_phone, ''), p_role, COALESCE(p_permissions, '{}'::jsonb), COALESCE(p_is_blocked, false))
  ON CONFLICT (id) DO UPDATE SET
    full_name = CASE WHEN p_full_name <> '' THEN p_full_name ELSE public.profiles.full_name END,
    phone = CASE WHEN p_phone <> '' THEN p_phone ELSE public.profiles.phone END,
    email = CASE WHEN v_email <> '' THEN v_email ELSE public.profiles.email END,
    role = p_role,
    permissions = CASE WHEN p_role = 'admin' THEN '{}'::jsonb ELSE COALESCE(p_permissions, '{}'::jsonb) END,
    is_blocked = COALESCE(p_is_blocked, false),
    updated_at = now()
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_id IS NULL THEN 'staff.created' ELSE 'staff.updated' END, 'staff', v_uid::text,
    jsonb_build_object('email', v_profile.email, 'role', v_profile.role));

  RETURN jsonb_build_object(
    'id', v_profile.id, 'email', v_profile.email, 'full_name', v_profile.full_name,
    'role', v_profile.role, 'permissions', v_profile.permissions, 'is_blocked', v_profile.is_blocked
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_staff(uuid, text, text, text, text, text, jsonb, boolean) TO authenticated;

-- 15) Delete staff account (admin only) ----------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_staff(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_profile record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'You cannot delete your own account' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'staff.deleted', 'staff', p_user_id::text,
    jsonb_build_object('email', v_profile.email, 'role', v_profile.role));

  DELETE FROM auth.users WHERE id = p_user_id;
  RETURN jsonb_build_object('id', p_user_id, 'deleted', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_staff(uuid) TO authenticated;

-- 16) Send notification (queues/logs messages; in_app is delivered instantly) ---
CREATE OR REPLACE FUNCTION public.admin_send_notification(
  p_audience text DEFAULT 'all_customers',
  p_channel text DEFAULT 'in_app',
  p_subject text DEFAULT '',
  p_body text DEFAULT '',
  p_type text DEFAULT 'general',
  p_user_id uuid DEFAULT NULL,
  p_booking_id uuid DEFAULT NULL,
  p_trip_id uuid DEFAULT NULL,
  p_recipient text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_count integer := 0;
  v_status text := CASE WHEN p_channel = 'in_app' THEN 'sent' ELSE 'queued' END;
  v_row record;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;
  IF p_channel NOT IN ('email', 'sms', 'whatsapp', 'in_app') THEN
    RAISE EXCEPTION 'Invalid channel' USING ERRCODE = '22023';
  END IF;
  IF trim(COALESCE(p_subject, '')) = '' OR trim(COALESCE(p_body, '')) = '' THEN
    RAISE EXCEPTION 'Subject and message are required' USING ERRCODE = '22023';
  END IF;

  IF p_audience = 'all_customers' THEN
    FOR v_row IN SELECT id, email, phone FROM public.profiles WHERE role = 'customer' AND is_blocked = false LOOP
      INSERT INTO public.notifications (user_id, channel, recipient, subject, body, status, type, audience, created_by)
      VALUES (v_row.id, p_channel,
        CASE WHEN p_channel IN ('email', 'in_app') THEN COALESCE(NULLIF(v_row.email, ''), v_row.phone) ELSE COALESCE(NULLIF(v_row.phone, ''), v_row.email) END,
        p_subject, p_body, v_status, p_type, 'all_customers', v_actor);
      v_count := v_count + 1;
    END LOOP;
  ELSIF p_audience = 'trip_bookings' THEN
    IF p_trip_id IS NULL THEN
      RAISE EXCEPTION 'Trip is required' USING ERRCODE = '22023';
    END IF;
    FOR v_row IN
      SELECT DISTINCT b.id AS booking_id, b.user_id, b.customer_email, b.customer_phone
      FROM public.bookings b
      WHERE b.trip_id = p_trip_id AND b.status IN ('confirmed', 'held')
    LOOP
      INSERT INTO public.notifications (user_id, booking_id, channel, recipient, subject, body, status, type, audience, created_by)
      VALUES (v_row.user_id, v_row.booking_id, p_channel,
        CASE WHEN p_channel IN ('email', 'in_app') THEN COALESCE(NULLIF(v_row.customer_email, ''), v_row.customer_phone) ELSE COALESCE(NULLIF(v_row.customer_phone, ''), v_row.customer_email) END,
        p_subject, p_body, v_status, p_type, 'trip_bookings', v_actor);
      v_count := v_count + 1;
    END LOOP;
  ELSIF p_audience = 'admins' THEN
    INSERT INTO public.notifications (channel, recipient, subject, body, status, type, audience, created_by)
    VALUES (p_channel, COALESCE(NULLIF(trim(p_recipient), ''), 'admin'), p_subject, p_body, v_status, p_type, 'admins', v_actor);
    v_count := 1;
  ELSE
    INSERT INTO public.notifications (user_id, booking_id, channel, recipient, subject, body, status, type, audience, created_by)
    VALUES (p_user_id, p_booking_id, p_channel, COALESCE(NULLIF(trim(p_recipient), ''), 'customer'), p_subject, p_body, v_status, p_type, 'customer', v_actor);
    v_count := 1;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'notification.sent', 'notification',
    COALESCE(p_trip_id::text, p_user_id::text, p_booking_id::text, 'broadcast'),
    jsonb_build_object('audience', p_audience, 'channel', p_channel, 'type', p_type, 'count', v_count));

  RETURN jsonb_build_object('sent', v_count, 'status', v_status);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_send_notification(text, text, text, text, text, uuid, uuid, uuid, text) TO authenticated;
