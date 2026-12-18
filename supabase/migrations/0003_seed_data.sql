-- ============================================================================
-- RANSILU EXPRESS — Initial Sri Lankan Routes, Buses & Scheduled Trips
-- Migration: 0003_seed_data.sql (Idempotent seed for fresh database)
-- ============================================================================

DO $$
DECLARE
  v_route_cmb_kdy uuid;
  v_route_cmb_gle uuid;
  v_route_cmb_jaf uuid;
  v_route_cmb_bad uuid;
  v_route_cmb_mtr uuid;
  v_route_cmb_nel uuid;

  v_bus_1 uuid;
  v_bus_2 uuid;
  v_bus_3 uuid;
  v_bus_4 uuid;

  v_layout_45 jsonb;
  v_layout_49 jsonb;
  v_seats_45 jsonb := '[]'::jsonb;
  v_seats_49 jsonb := '[]'::jsonb;
  v_r integer;
  v_seat_num integer;
  v_base_date timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo';
BEGIN
  -- Skip if routes already exist
  IF EXISTS (SELECT 1 FROM public.routes LIMIT 1) THEN
    RETURN;
  END IF;

  -- Build authentic 45-seat 2x2 Super Luxury layout (10 rows of 4 + 5-seat rear bench)
  v_seat_num := 1;
  FOR v_r IN 1..10 LOOP
    v_seats_45 := v_seats_45
      || jsonb_build_object('number', v_seat_num::text, 'row', v_r, 'col', 1, 'side', 'left', 'type', 'window')
      || jsonb_build_object('number', (v_seat_num+1)::text, 'row', v_r, 'col', 2, 'side', 'left', 'type', 'aisle')
      || jsonb_build_object('number', (v_seat_num+2)::text, 'row', v_r, 'col', 4, 'side', 'right', 'type', 'aisle')
      || jsonb_build_object('number', (v_seat_num+3)::text, 'row', v_r, 'col', 5, 'side', 'right', 'type', 'window');
    v_seat_num := v_seat_num + 4;
  END LOOP;
  -- Row 11: 5 rear seats (41..45)
  FOR v_r IN 1..5 LOOP
    v_seats_45 := v_seats_45 || jsonb_build_object('number', v_seat_num::text, 'row', 11, 'col', v_r, 'side', 'rear', 'type', CASE WHEN v_r IN (1,5) THEN 'window' ELSE 'middle' END);
    v_seat_num := v_seat_num + 1;
  END LOOP;

  v_layout_45 := jsonb_build_object(
    'rows', 11,
    'cols', 5,
    'aisleCol', 3,
    'driverSide', 'right',
    'doorRow', 1,
    'seats', v_seats_45
  );

  -- Build authentic 49-seat 2x2 Express Luxury layout (11 rows of 4 + 5-seat rear bench)
  v_seat_num := 1;
  FOR v_r IN 1..11 LOOP
    v_seats_49 := v_seats_49
      || jsonb_build_object('number', v_seat_num::text, 'row', v_r, 'col', 1, 'side', 'left', 'type', 'window')
      || jsonb_build_object('number', (v_seat_num+1)::text, 'row', v_r, 'col', 2, 'side', 'left', 'type', 'aisle')
      || jsonb_build_object('number', (v_seat_num+2)::text, 'row', v_r, 'col', 4, 'side', 'right', 'type', 'aisle')
      || jsonb_build_object('number', (v_seat_num+3)::text, 'row', v_r, 'col', 5, 'side', 'right', 'type', 'window');
    v_seat_num := v_seat_num + 4;
  END LOOP;
  FOR v_r IN 1..5 LOOP
    v_seats_49 := v_seats_49 || jsonb_build_object('number', v_seat_num::text, 'row', 12, 'col', v_r, 'side', 'rear', 'type', CASE WHEN v_r IN (1,5) THEN 'window' ELSE 'middle' END);
    v_seat_num := v_seat_num + 1;
  END LOOP;

  v_layout_49 := jsonb_build_object(
    'rows', 12,
    'cols', 5,
    'aisleCol', 3,
    'driverSide', 'right',
    'doorRow', 1,
    'seats', v_seats_49
  );

  -- Insert Routes
  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Kandy', 115, 210, true) RETURNING id INTO v_route_cmb_kdy;

  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Galle', 126, 135, true) RETURNING id INTO v_route_cmb_gle;

  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Jaffna', 398, 480, true) RETURNING id INTO v_route_cmb_jaf;

  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Badulla', 228, 360, true) RETURNING id INTO v_route_cmb_bad;

  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Matara', 160, 165, true) RETURNING id INTO v_route_cmb_mtr;

  INSERT INTO public.routes (origin, destination, distance_km, estimated_duration_mins, is_popular)
  VALUES ('Colombo', 'Nuwara Eliya', 168, 300, true) RETURNING id INTO v_route_cmb_nel;

  -- Insert Route Stops
  INSERT INTO public.route_stops (route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping) VALUES
    (v_route_cmb_kdy, 'Colombo Fort (Bastian Mawatha)', 1, 0, true, false),
    (v_route_cmb_kdy, 'Kadawatha Highway Entrance', 2, 35, true, false),
    (v_route_cmb_kdy, 'Kegalle Town', 3, 125, true, true),
    (v_route_cmb_kdy, 'Peradeniya', 4, 185, false, true),
    (v_route_cmb_kdy, 'Kandy Goods Shed Bus Stand', 5, 210, false, true),

    (v_route_cmb_gle, 'Makumbura Multimodal Center', 1, 0, true, false),
    (v_route_cmb_gle, 'Kottawa Interchange', 2, 10, true, false),
    (v_route_cmb_gle, 'Pinnaduwa Exit', 3, 115, false, true),
    (v_route_cmb_gle, 'Galle Central Bus Stand', 4, 135, false, true),

    (v_route_cmb_jaf, 'Colombo Fort (Bastian Mawatha)', 1, 0, true, false),
    (v_route_cmb_jaf, 'Kurunegala', 2, 135, true, true),
    (v_route_cmb_jaf, 'Vavuniya', 3, 330, true, true),
    (v_route_cmb_jaf, 'Jaffna Central Bus Stand', 4, 480, false, true);

  -- Insert Buses
  INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities)
  VALUES ('Ransilu Gold Liner', 'ND-4582', 'Super Luxury', 45, v_layout_45, ARRAY['AC', 'Reclining Seats', 'USB Charging', 'Wi-Fi', 'GPS Tracking'])
  RETURNING id INTO v_bus_1;

  INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities)
  VALUES ('Ransilu Highway Cruiser', 'NE-7721', 'Super Luxury', 45, v_layout_45, ARRAY['AC', 'Reclining Seats', 'USB Charging', 'Luggage Bay'])
  RETURNING id INTO v_bus_2;

  INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities)
  VALUES ('Ransilu Northern Star', 'NC-9104', 'Luxury', 49, v_layout_49, ARRAY['AC', 'Adjustable Seats', 'Reading Light', 'GPS Tracking'])
  RETURNING id INTO v_bus_3;

  INSERT INTO public.buses (name, registration_number, bus_type, total_seats, layout_config, amenities)
  VALUES ('Ransilu Highland Express', 'NF-3310', 'Luxury', 49, v_layout_49, ARRAY['AC', 'Reclining Seats', 'USB Charging'])
  RETURNING id INTO v_bus_4;

  -- Insert Trips for Today + Next 7 Days
  FOR v_r IN 0..7 LOOP
    -- Colombo -> Kandy (06:30 & 14:30)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_kdy, v_bus_1,
      v_base_date + make_interval(days => v_r, hours => 6, mins => 30),
      v_base_date + make_interval(days => v_r, hours => 10, mins => 0),
      1450, 75, 300
    );
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_kdy, v_bus_4,
      v_base_date + make_interval(days => v_r, hours => 14, mins => 30),
      v_base_date + make_interval(days => v_r, hours => 18, mins => 0),
      1350, 75, 300
    );

    -- Colombo -> Galle (08:00 & 16:00)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_gle, v_bus_2,
      v_base_date + make_interval(days => v_r, hours => 8, mins => 0),
      v_base_date + make_interval(days => v_r, hours => 10, mins => 15),
      1250, 60, 300
    );
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_gle, v_bus_1,
      v_base_date + make_interval(days => v_r, hours => 16, mins => 0),
      v_base_date + make_interval(days => v_r, hours => 18, mins => 15),
      1300, 60, 300
    );

    -- Colombo -> Jaffna (21:00 Night Express)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_jaf, v_bus_3,
      v_base_date + make_interval(days => v_r, hours => 21, mins => 0),
      v_base_date + make_interval(days => v_r + 1, hours => 5, mins => 0),
      3600, 120, 300
    );

    -- Colombo -> Matara (09:30)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_mtr, v_bus_2,
      v_base_date + make_interval(days => v_r, hours => 9, mins => 30),
      v_base_date + make_interval(days => v_r, hours => 12, mins => 15),
      1550, 75, 300
    );

    -- Colombo -> Badulla (20:30)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_bad, v_bus_4,
      v_base_date + make_interval(days => v_r, hours => 20, mins => 30),
      v_base_date + make_interval(days => v_r + 1, hours => 2, mins => 30),
      2650, 100, 300
    );

    -- Colombo -> Nuwara Eliya (07:15)
    INSERT INTO public.trips (route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds)
    VALUES (
      v_route_cmb_nel, v_bus_1,
      v_base_date + make_interval(days => v_r, hours => 7, mins => 15),
      v_base_date + make_interval(days => v_r, hours => 12, mins => 15),
      2100, 90, 300
    );
  END LOOP;
END $$;
