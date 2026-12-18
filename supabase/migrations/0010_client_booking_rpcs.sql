-- ============================================================================
-- RANSILU EXPRESS — Enable Direct Atomic RPC Booking (Fallback when Edge
-- Functions are not yet deployed)
-- Migration: 0010_client_booking_rpcs.sql
--
-- Security notes:
-- * hold_seats, confirm_booking, and cancel_booking all run with strict
--   internal validation: FOR UPDATE trip lock, unique active seat index,
--   server-side LKR pricing, hold expiration checks, and session_token /
--   auth.uid() ownership checks.
-- * verify_payment_webhook remains STRICTLY restricted to service_role only.
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.hold_seats(uuid, text[], text, uuid, jsonb, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_booking(uuid, text, uuid, text, text, text, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, uuid, text, boolean, text) TO anon, authenticated;
