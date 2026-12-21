-- Replace the fleet with 2 buses, one per corridor:
--   NG-5420 (Ransilu Central Liner, 35 seats) — Gampola <-> Colombo
--   ND-4582 (Ransilu Gold Liner, 45 seats)    — Kandy <-> Colombo
-- Existing seat layouts, amenities, image and operating days are carried over.

BEGIN;

CREATE TEMP TABLE keep_buses ON COMMIT DROP AS
SELECT name, registration_number, bus_type, total_seats, layout_config, amenities, is_active, image_url, operating_days
FROM public.buses
WHERE registration_number IN ('NG-5420', 'ND-4582');

-- Clear the previous schedule (0 bookings / 0 payments at time of writing).
DELETE FROM public.payments;
DELETE FROM public.bookings;
DELETE FROM public.trips;
DELETE FROM public.buses;

INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities, is_active, image_url, operating_days)
SELECT name, registration_number, bus_type, total_seats, layout_config, amenities, is_active, image_url, operating_days
FROM keep_buses;

-- Daily schedule from today (only still-upcoming departures) through 8 days ahead, Colombo time, only the 2 buses.
WITH schedule(origin, destination, dep_time, bus_reg, price_lkr) AS (
  VALUES
    ('Gampola', 'Colombo', time '05:45', 'NG-5420', 1080),
    ('Gampola', 'Colombo', time '13:30', 'NG-5420', 1080),
    ('Colombo', 'Gampola', time '06:15', 'NG-5420', 1018),
    ('Colombo', 'Gampola', time '14:45', 'NG-5420', 1018),
    ('Colombo', 'Kandy',   time '06:30', 'ND-4582', 1018),
    ('Colombo', 'Kandy',   time '14:30', 'ND-4582', 1018),
    ('Kandy',   'Colombo', time '07:00', 'ND-4582', 1080),
    ('Kandy',   'Colombo', time '15:30', 'ND-4582', 1080)
),
days AS (
  SELECT generate_series(
    (date_trunc('day', now() AT TIME ZONE 'Asia/Colombo'))::date,
    (date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') + interval '8 days')::date,
    interval '1 day'
  )::date AS d
),
planned AS (
  SELECT r.id AS route_id,
         b.id AS bus_id,
         ((d.d + s.dep_time)::timestamp AT TIME ZONE 'Asia/Colombo') AS dep,
         (((d.d + s.dep_time) + make_interval(mins => r.estimated_duration_mins))::timestamp AT TIME ZONE 'Asia/Colombo') AS arr,
         s.price_lkr
  FROM schedule s
  JOIN days d ON true
  JOIN public.routes r ON r.origin = s.origin AND r.destination = s.destination
  JOIN public.buses b ON b.registration_number = s.bus_reg
)
INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats)
SELECT route_id, bus_id, dep, arr, price_lkr, 75, 300, 'scheduled', '{}'
FROM planned
WHERE dep > now();

COMMIT;
