-- ============================================================================
-- RANSILU EXPRESS — Lookup passenger bookings by normalized phone number
-- Used on My Bookings after OTP verification (guest or signed-in)
-- Migration: 0026_lookup_bookings_by_phone.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.lookup_bookings_by_phone(p_phone text)
RETURNS TABLE (
  id uuid,
  booking_ref text,
  status text,
  boarding_stop text,
  dropping_stop text,
  total_amount_lkr integer,
  created_at timestamptz,
  departure_time timestamptz,
  origin text,
  destination text,
  bus_name text,
  bus_type text,
  seats text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  v_tail text;
BEGIN
  IF length(v_digits) < 9 THEN
    RETURN;
  END IF;
  v_tail := right(v_digits, 9);

  RETURN QUERY
  SELECT
    b.id,
    b.booking_ref,
    b.status,
    COALESCE(b.boarding_stop, ''),
    COALESCE(b.dropping_stop, ''),
    b.total_amount_lkr,
    b.created_at,
    t.departure_time,
    r.origin,
    r.destination,
    bu.name AS bus_name,
    bu.bus_type,
    COALESCE((
      SELECT string_agg(sr.seat_number, ', ' ORDER BY sr.seat_number)
      FROM public.seat_reservations sr
      WHERE sr.booking_id = b.id
        AND sr.status IN ('confirmed', 'held')
    ), '') AS seats
  FROM public.bookings b
  JOIN public.trips t ON t.id = b.trip_id
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses bu ON bu.id = t.bus_id
  WHERE right(regexp_replace(COALESCE(b.customer_phone, ''), '\D', '', 'g'), 9) = v_tail
  ORDER BY b.created_at DESC
  LIMIT 20;
END;
$$;

GRANT EXECUTE ON FUNCTION public.lookup_bookings_by_phone(text) TO anon, authenticated;
