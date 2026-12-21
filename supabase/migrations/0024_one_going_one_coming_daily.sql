-- ============================================================================
-- RANSILU EXPRESS — Clean Daily Schedule: 2 Buses, 1 Going + 1 Coming / day
--   Bus 1 (NG-5420, Rosa 32-seat):
--     Going:  Gampola -> Colombo @ 05:45 (Asia/Colombo)
--     Coming: Colombo -> Gampola @ 14:45 (Asia/Colombo)
--   Bus 2 (ND-4582, Super Luxury 45-seat):
--     Going:  Kandy   -> Colombo @ 07:00 (Asia/Colombo)
--     Coming: Colombo -> Kandy   @ 14:30 (Asia/Colombo)
-- Never deletes any trip that has bookings attached.
-- Migration: 0024_one_going_one_coming_daily.sql
-- ============================================================================

DELETE FROM public.trips t
USING public.routes r
WHERE t.route_id = r.id
  AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.trip_id = t.id)
  AND (
    -- Remove duplicate afternoon Gampola -> Colombo (keep 05:45 morning)
    (lower(r.origin) = 'gampola' AND lower(r.destination) = 'colombo'
      AND to_char(t.departure_time AT TIME ZONE 'Asia/Colombo', 'HH24:MI') <> '05:45')
    -- Remove duplicate early morning Colombo -> Gampola (keep 14:45 return)
    OR (lower(r.origin) = 'colombo' AND lower(r.destination) = 'gampola'
      AND to_char(t.departure_time AT TIME ZONE 'Asia/Colombo', 'HH24:MI') <> '14:45')
    -- Remove duplicate afternoon Kandy -> Colombo (keep 07:00 morning)
    OR (lower(r.origin) = 'kandy' AND lower(r.destination) = 'colombo'
      AND to_char(t.departure_time AT TIME ZONE 'Asia/Colombo', 'HH24:MI') <> '07:00')
    -- Remove duplicate early morning Colombo -> Kandy (keep 14:30 return)
    OR (lower(r.origin) = 'colombo' AND lower(r.destination) = 'kandy'
      AND to_char(t.departure_time AT TIME ZONE 'Asia/Colombo', 'HH24:MI') <> '14:30')
  );
