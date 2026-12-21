-- ============================================================================
-- RANSILU EXPRESS — Allow passenger to change boarding/dropping stops on Checkout
-- Migration: 0022_update_booking_stops.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_booking_stops(
  p_booking_id uuid,
  p_session_token text,
  p_boarding_stop text DEFAULT NULL,
  p_dropping_stop text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  IF v_booking.session_token IS DISTINCT FROM p_session_token THEN
    RAISE EXCEPTION 'UNAUTHORIZED_BOOKING_ACCESS';
  END IF;

  IF v_booking.status NOT IN ('held', 'passenger_pending', 'awaiting_payment') THEN
    RAISE EXCEPTION 'BOOKING_NOT_EDITABLE';
  END IF;

  UPDATE public.bookings
  SET
    boarding_stop = COALESCE(NULLIF(trim(p_boarding_stop), ''), boarding_stop),
    dropping_stop = COALESCE(NULLIF(trim(p_dropping_stop), ''), dropping_stop),
    updated_at = now()
  WHERE id = p_booking_id
  RETURNING * INTO v_booking;

  RETURN jsonb_build_object(
    'booking_id', v_booking.id,
    'boarding_stop', v_booking.boarding_stop,
    'dropping_stop', v_booking.dropping_stop
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_booking_stops(uuid, text, text, text) TO anon, authenticated;
