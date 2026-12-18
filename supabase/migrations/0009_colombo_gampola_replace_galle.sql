-- ============================================================================
-- RANSILU EXPRESS — Replace Colombo -> Galle with Colombo -> Gampola
-- Migration: 0009_colombo_gampola_replace_galle.sql
-- ============================================================================

DO $$
DECLARE
  v_route_cmb_gle uuid;
  v_route_cmb_gmp uuid;
  v_bus_gmp uuid;
  v_base_date timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo';
  v_d integer;
BEGIN
  -- 1. Hide Colombo -> Galle safely (preserve any historical bookings/trips)
  SELECT id INTO v_route_cmb_gle
  FROM public.routes
  WHERE lower(origin) = 'colombo' AND lower(destination) = 'galle'
  LIMIT 1;

  IF v_route_cmb_gle IS NOT NULL THEN
    UPDATE public.routes
    SET is_active = false, is_popular = false, updated_at = now()
    WHERE id = v_route_cmb_gle;
  END IF;

  -- 2. Add Colombo -> Gampola route & stops if missing
  SELECT id INTO v_route_cmb_gmp
  FROM public.routes
  WHERE lower(origin) = 'colombo' AND lower(destination) = 'gampola'
  LIMIT 1;

  IF v_route_cmb_gmp IS NULL THEN
    INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular, is_active)
    VALUES ('Colombo', 'Gampola', 132, 240, true, true)
    RETURNING id INTO v_route_cmb_gmp;

    INSERT INTO public.route_stops (route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping) VALUES
      (v_route_cmb_gmp, 'Colombo Fort (Bastian Mawatha)', 1, 0, true, false),
      (v_route_cmb_gmp, 'Kadawatha Highway Entrance', 2, 35, true, false),
      (v_route_cmb_gmp, 'Kegalle Town', 3, 130, true, true),
      (v_route_cmb_gmp, 'Peradeniya Junction', 4, 210, false, true),
      (v_route_cmb_gmp, 'Gampola Bus Stand', 5, 240, false, true);
  ELSE
    UPDATE public.routes
    SET is_active = true, is_popular = true, updated_at = now()
    WHERE id = v_route_cmb_gmp;
  END IF;

  -- 3. Use Ransilu Central Liner (or fallback to first active bus)
  SELECT id INTO v_bus_gmp
  FROM public.buses
  WHERE registration_number = 'NG-5420'
  LIMIT 1;

  IF v_bus_gmp IS NULL THEN
    SELECT id INTO v_bus_gmp FROM public.buses WHERE is_active = true LIMIT 1;
  END IF;

  -- 4. Schedule daily Colombo -> Gampola departures for next 8 days (06:15 & 14:45)
  FOR v_d IN 0..7 LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_cmb_gmp
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 6, mins => 15)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_cmb_gmp,
        v_bus_gmp,
        v_base_date + make_interval(days => v_d, hours => 6, mins => 15),
        v_base_date + make_interval(days => v_d, hours => 10, mins => 15),
        1600, 75, 300
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.trips
      WHERE route_id = v_route_cmb_gmp
        AND departure_time = v_base_date + make_interval(days => v_d, hours => 14, mins => 45)
    ) THEN
      INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
      VALUES (
        v_route_cmb_gmp,
        v_bus_gmp,
        v_base_date + make_interval(days => v_d, hours => 14, mins => 45),
        v_base_date + make_interval(days => v_d, hours => 18, mins => 45),
        1600, 75, 300
      );
    END IF;
  END LOOP;
END $$;
