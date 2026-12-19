-- Reset the schedule to only the Gampola <-> Colombo and Kandy <-> Colombo routes:
--   Gampola -> Colombo   LKR 1080
--   Kandy -> Colombo     LKR 1080
--   Colombo -> Gampola   LKR 1018
--   Colombo -> Kandy     LKR 1018

BEGIN;

-- trips are referenced with ON DELETE RESTRICT from bookings and seat_reservations,
-- and bookings are referenced with ON DELETE RESTRICT from payments.
DELETE FROM public.payments;
DELETE FROM public.bookings;
DELETE FROM public.trips;

-- Only the four Gampola / Kandy routes stay active.
UPDATE public.routes
SET is_active = ((origin = 'Gampola' AND destination = 'Colombo')
              OR (origin = 'Colombo' AND destination = 'Gampola')
              OR (origin = 'Kandy' AND destination = 'Colombo')
              OR (origin = 'Colombo' AND destination = 'Kandy'));

-- Same daily departure times and buses as before, 8 days starting tomorrow (Colombo time).
WITH schedule(origin, destination, dep_time, bus_reg, price_lkr) AS (
  VALUES
    ('Gampola', 'Colombo', time '05:45', 'NG-5420', 1080),
    ('Gampola', 'Colombo', time '13:30', 'NG-5420', 1080),
    ('Colombo', 'Gampola', time '06:15', 'NG-5420', 1018),
    ('Colombo', 'Gampola', time '14:45', 'NG-5420', 1018),
    ('Colombo', 'Kandy',   time '06:30', 'ND-4582', 1018),
    ('Colombo', 'Kandy',   time '14:30', 'NF-3310', 1018),
    ('Kandy',   'Colombo', time '07:00', 'ND-4582', 1080),
    ('Kandy',   'Colombo', time '15:30', 'ND-4582', 1080)
),
days AS (
  SELECT generate_series(
    (date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') + interval '1 day')::date,
    (date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') + interval '8 days')::date,
    interval '1 day'
  )::date AS d
)
INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats)
SELECT r.id,
       b.id,
       ((d.d + s.dep_time)::timestamp AT TIME ZONE 'Asia/Colombo'),
       (((d.d + s.dep_time) + make_interval(mins => r.estimated_duration_mins))::timestamp AT TIME ZONE 'Asia/Colombo'),
       s.price_lkr,
       75,
       300,
       'scheduled',
       '{}'
FROM schedule s
JOIN days d ON true
JOIN public.routes r ON r.origin = s.origin AND r.destination = s.destination
JOIN public.buses b ON b.registration_number = s.bus_reg;

COMMIT;
