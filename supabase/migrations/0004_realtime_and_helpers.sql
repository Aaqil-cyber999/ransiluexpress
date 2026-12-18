-- ============================================================================
-- RANSILU EXPRESS — Session Restore, Admin Stats & Realtime
-- Migration: 0004_realtime_and_helpers.sql
-- ============================================================================

-- Securely restore a customer's booking by booking_id + session_token (or auth.uid())
CREATE OR REPLACE FUNCTION public.get_booking_details(
  p_booking_id uuid,
  p_session_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking record;
  v_trip record;
  v_seats jsonb;
  v_uid uuid := (SELECT auth.uid());
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Verify ownership via session_token, auth.uid(), or admin/staff
  IF NOT (
    (p_session_token IS NOT NULL AND v_booking.session_token = p_session_token)
    OR (v_uid IS NOT NULL AND v_booking.user_id = v_uid)
    OR public.is_admin_or_staff()
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT
    t.id, t.departure_time, t.arrival_time, t.price_lkr, t.service_fee_lkr, t.status AS trip_status,
    r.origin, r.destination, r.estimated_duration_mins,
    b.name AS bus_name, b.bus_type, b.registration_number
  INTO v_trip
  FROM public.trips t
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.id = v_booking.trip_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'seat_number', sr.seat_number,
      'status', sr.status,
      'passenger_name', sr.passenger_name,
      'passenger_gender', sr.passenger_gender,
      'price_lkr', sr.price_lkr,
      'expires_at', sr.expires_at
    ) ORDER BY sr.seat_number
  ), '[]'::jsonb)
  INTO v_seats
  FROM public.seat_reservations sr
  WHERE sr.booking_id = v_booking.id;

  RETURN jsonb_build_object(
    'id', v_booking.id,
    'booking_ref', v_booking.booking_ref,
    'trip_id', v_booking.trip_id,
    'status', v_booking.status,
    'boarding_stop', v_booking.boarding_stop,
    'dropping_stop', v_booking.dropping_stop,
    'customer_name', v_booking.customer_name,
    'customer_phone', v_booking.customer_phone,
    'customer_email', v_booking.customer_email,
    'subtotal_lkr', v_booking.subtotal_lkr,
    'service_fee_lkr', v_booking.service_fee_lkr,
    'total_amount_lkr', v_booking.total_amount_lkr,
    'hold_expires_at', v_booking.hold_expires_at,
    'confirmed_at', v_booking.confirmed_at,
    'created_at', v_booking.created_at,
    'trip', to_jsonb(v_trip),
    'seats', v_seats
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_booking_details(uuid, text) TO anon, authenticated;

-- Admin dashboard aggregated stats
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_bookings integer;
  v_confirmed_bookings integer;
  v_pending_bookings integer;
  v_held_seats integer;
  v_confirmed_seats integer;
  v_total_capacity integer;
  v_verified_revenue bigint;
  v_confirmed_booking_revenue bigint;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'Forbidden: admin or staff access required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.expire_stale_holds(NULL);

  SELECT count(*)::integer INTO v_total_bookings FROM public.bookings;
  SELECT count(*)::integer INTO v_confirmed_bookings FROM public.bookings WHERE status = 'confirmed';
  SELECT count(*)::integer INTO v_pending_bookings FROM public.bookings WHERE status IN ('held', 'passenger_pending', 'awaiting_payment', 'payment_verifying');

  SELECT count(*)::integer INTO v_held_seats
  FROM public.seat_reservations
  WHERE status = 'held' AND expires_at > now();

  SELECT count(*)::integer INTO v_confirmed_seats
  FROM public.seat_reservations sr
  JOIN public.trips t ON t.id = sr.trip_id
  WHERE sr.status = 'confirmed' AND t.status IN ('scheduled', 'boarding');

  SELECT COALESCE(sum(b.total_seats - COALESCE(array_length(t.blocked_seats, 1), 0)), 0)::integer
  INTO v_total_capacity
  FROM public.trips t
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.status IN ('scheduled', 'boarding');

  SELECT COALESCE(sum(amount_lkr), 0)::bigint INTO v_verified_revenue
  FROM public.payments WHERE status = 'verified';

  SELECT COALESCE(sum(total_amount_lkr), 0)::bigint INTO v_confirmed_booking_revenue
  FROM public.bookings WHERE status = 'confirmed';

  RETURN jsonb_build_object(
    'total_bookings', v_total_bookings,
    'confirmed_bookings', v_confirmed_bookings,
    'pending_bookings', v_pending_bookings,
    'held_seats', v_held_seats,
    'confirmed_seats', v_confirmed_seats,
    'available_seats', GREATEST(0, v_total_capacity - v_confirmed_seats - v_held_seats),
    'occupancy_rate', CASE WHEN v_total_capacity > 0 THEN round(((v_confirmed_seats::numeric / v_total_capacity::numeric) * 100), 1) ELSE 0 END,
    'verified_revenue_lkr', v_verified_revenue,
    'confirmed_booking_value_lkr', v_confirmed_booking_revenue
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;

-- Enable Supabase Realtime on seat_reservations & trips (for live seat map updates)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.seat_reservations;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trips;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
