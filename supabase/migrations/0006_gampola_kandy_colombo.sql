-- ============================================================================
-- RANSILU EXPRESS — Add Gampola -> Colombo & Kandy -> Colombo Routes & Trips
-- Migration: 0006_gampola_kandy_colombo.sql
-- ============================================================================

DO $$
DECLARE
  v_route_gmp_cmb uuid;
  v_route_kdy_cmb uuid;
  v_bus_gmp uuid;
  v_bus_kdy uuid;
  v_layout_45 jsonb;
  v_base_date timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo';
  v_d integer;
BEGIN
  -- Reuse existing 45-seat layout from Ransilu Gold Liner
  SELECT layout_config INTO v_layout_45
  FROM public.buses
  WHERE registration_number = 'ND-4582'
  LIMIT 1;

  -- Ensure Gampola -> Colombo route exists
  SELECT id INTO v_route_gmp_cmb
  FROM public.routes
  WHERE lower(origin) = 'gampola' AND lower(destination) = 'colombo'
  LIMIT 1;

  IF v_route_gmp_cmb IS NULL THEN
    INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular, is_active)
    VALUES ('Gampola', 'Colombo', 132, 240, true, true)
    RETURNING id INTO v_route_gmp_cmb;

    INSERT INTO public.route_stops (route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping) VALUES
      (v_route_gmp_cmb, 'Gampola Bus Stand', 1, 0, true, false),
      (v_route_gmp_cmb, 'Peradeniya Junction', 2, 25, true, false),
      (v_route_gmp_cmb, 'Kegalle Town', 3, 100, true, true),
      (v_route_gmp_cmb, 'Kadawatha Highway Entrance', 4, 200, false, true),
      (v_route_gmp_cmb, 'Colombo Fort (Bastian Mawatha)', 5, 240, false, true);
  END IF;

  -- Ensure Kandy -> Colombo route exists
  SELECT id INTO v_route_kdy_cmb
  FROM public.routes
  WHERE lower(origin) = 'kandy' AND lower(destination) = 'colombo'
  LIMIT 1;

  IF v_route_kdy_cmb IS NULL THEN
    INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular, is_active)
    VALUES ('Kandy', 'Colombo', 115, 210, true, true)
    RETURNING id INTO v_route_kdy_cmb;

    INSERT INTO public.route_stops (route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping) VALUES
      (v_route_kdy_cmb, 'Kandy Goods Shed Bus Stand', 1, 0, true, false),
      (v_route_kdy_cmb, 'Peradeniya', 2, 20, true, false),
      (v_route_kdy_cmb, 'Kegalle Town', 3, 85, true, true),
      (v_route_kdy_cmb, 'Kadawatha Highway Entrance', 4, 175, false, true),
      (v_route_kdy_cmb, 'Colombo Fort (Bastian Mawatha)', 5, 210, false, true);
  END IF;

  -- Add dedicated bus for Gampola -> Colombo if missing
  SELECT id INTO v_bus_gmp
  FROM public.buses
  WHERE registration_number = 'NG-5420'
  LIMIT 1;

  IF v_bus_gmp IS NULL THEN
    INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities, is_active)
    VALUES (
      'Ransilu Central Liner',
      'NG-5420',
      'Super Luxury',
      45,
      v_layout_45,
      ARRAY['AC', 'Reclining Seats', 'USB Charging', 'Wi-Fi', 'GPS Tracking'],
      true
    )
    RETURNING id INTO v_bus_gmp;
  END IF;

  -- Reuse Ransilu Highland Express or Gold Liner for Kandy -> Colombo
  SELECT id INTO v_bus_kdy
  FROM public.buses
  WHERE registration_number = 'ND-4582'
  LIMIT 1;

  -- Schedule daily trips for next 8 days if not already scheduled
  FOR v_d IN 0..7 LOOP
    -- Gampola -> Colombo (05:45 & 13:30)
    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_gmp_cmb
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 5, mins => 45)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_gmp_cmb,
        v_bus_gmp,
        v_base_date + make_interval(days => v_d, hours => 5, mins => 45),
        v_base_date + make_interval(days => v_d, hours => 9, mins => 45),
        1600, 75, 300
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_gmp_cmb
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 13, mins => 30)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_gmp_cmb,
        v_bus_gmp,
        v_base_date + make_interval(days => v_d, hours => 13, mins => 30),
        v_base_date + make_interval(days => v_d, hours => 17, mins => 30),
        1600, 75, 300
      );
    END IF;

    -- Kandy -> Colombo (07:00 & 15:30)
    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_kdy_cmb
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 7, mins => 0)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_kdy_cmb,
        v_bus_kdy,
        v_base_date + make_interval(days => v_d, hours => 7, mins => 0),
        v_base_date + make_interval(days => v_d, hours => 10, mins => 30),
        1450, 75, 300
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_kdy_cmb
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 15, mins => 30)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_kdy_cmb,
        v_bus_kdy,
        v_base_date + make_interval(days => v_d, hours => 15, mins => 30),
        v_base_date + make_interval(days => v_d, hours => 19, mins => 0),
        1450, 75, 300
      );
    END IF;
  END LOOP;
END $$;
