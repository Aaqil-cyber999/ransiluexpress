-- Public QR verification: resolve a booking by its reference (printed on the
-- ticket QR) and return the fields a conductor/admin needs to check a ticket.
-- Deliberately excludes customer phone/email.

CREATE OR REPLACE FUNCTION public.verify_ticket(p_booking_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking record;
  v_trip record;
  v_seats jsonb;
BEGIN
  IF p_booking_ref IS NULL OR length(trim(p_booking_ref)) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE upper(booking_ref) = upper(trim(p_booking_ref))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    t.id, t.departure_time, t.arrival_time, t.status AS trip_status,
    r.origin, r.destination, r.estimated_duration_mins,
    b.name AS bus_name, b.bus_type, b.registration_number
  INTO v_trip
  FROM public.trips t
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.id = v_booking.trip_id;

  WITH active AS (
    SELECT sr.seat_number, sr.status, sr.passenger_name, sr.passenger_gender, sr.price_lkr
    FROM public.seat_reservations sr
    WHERE sr.booking_id = v_booking.id
      AND sr.status IN ('confirmed', 'held')
  ),
  latest AS (
    SELECT DISTINCT ON (sr.seat_number)
      sr.seat_number, sr.status, sr.passenger_name, sr.passenger_gender, sr.price_lkr
    FROM public.seat_reservations sr
    WHERE sr.booking_id = v_booking.id
    ORDER BY sr.seat_number, sr.updated_at DESC NULLS LAST, sr.expires_at DESC NULLS LAST
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'seat_number', x.seat_number,
      'status', x.status,
      'passenger_name', x.passenger_name,
      'passenger_gender', x.passenger_gender,
      'price_lkr', x.price_lkr
    ) ORDER BY x.seat_number
  ), '[]'::jsonb)
  INTO v_seats
  FROM (
    SELECT * FROM active
    UNION ALL
    SELECT * FROM latest WHERE NOT EXISTS (SELECT 1 FROM active)
  ) x;

  RETURN jsonb_build_object(
    'booking_ref', v_booking.booking_ref,
    'status', v_booking.status,
    'customer_name', v_booking.customer_name,
    'boarding_stop', v_booking.boarding_stop,
    'dropping_stop', v_booking.dropping_stop,
    'total_amount_lkr', v_booking.total_amount_lkr,
    'confirmed_at', v_booking.confirmed_at,
    'cancelled_at', v_booking.cancelled_at,
    'cancellation_reason', v_booking.cancellation_reason,
    'created_at', v_booking.created_at,
    'trip', to_jsonb(v_trip),
    'seats', v_seats
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_ticket(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
