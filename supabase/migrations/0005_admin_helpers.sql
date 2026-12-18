-- ============================================================================
-- RANSILU EXPRESS — Admin Passenger Manifest & Seat Blocking Helpers
-- Migration: 0005_admin_helpers.sql
-- ============================================================================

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
  ORDER BY sr.seat_number::integer;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_trip_manifest(uuid) TO authenticated;
