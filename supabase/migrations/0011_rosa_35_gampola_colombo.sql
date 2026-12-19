-- ============================================================================
-- RANSILU EXPRESS — Switch Gampola -> Colombo bus (NG-5420) to Rosa 35-Seat
-- Layout: Driver right, Door left, 1 single left (9 rows) + 2 right (9 rows)
--         + 3 middle jumping seats (J1-J3) + 5 rear bench = 35 seats total
-- Migration: 0011_rosa_35_gampola_colombo.sql
-- ============================================================================

DO $$
DECLARE
  v_seats jsonb := '[]'::jsonb;
  v_num integer := 1;
  v_r integer;
  v_c integer;
BEGIN
  -- Rows 1-9: Left 1 single seat + Right 2 seats
  FOR v_r IN 1..9 LOOP
    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object('number', v_num::text, 'row', v_r, 'col', 1, 'side', 'left', 'type', 'window')
    );
    v_num := v_num + 1;

    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object('number', v_num::text, 'row', v_r, 'col', 4, 'side', 'right', 'type', 'aisle')
    );
    v_num := v_num + 1;

    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object('number', v_num::text, 'row', v_r, 'col', 5, 'side', 'right', 'type', 'window')
    );
    v_num := v_num + 1;
  END LOOP;

  -- 3 middle jumping seats (rows 4, 5, 6 in aisle col 3)
  FOR v_r IN 4..6 LOOP
    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object('number', 'J' || (v_r - 3)::text, 'row', v_r, 'col', 3, 'side', 'aisle', 'type', 'jumping')
    );
  END LOOP;

  -- Rear row (row 10): 5 bench seats across
  FOR v_c IN 1..5 LOOP
    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object(
        'number', v_num::text,
        'row', 10,
        'col', v_c,
        'side', 'rear',
        'type', CASE WHEN v_c IN (1, 5) THEN 'window' ELSE 'middle' END
      )
    );
    v_num := v_num + 1;
  END LOOP;

  -- Update Gampola -> Colombo dedicated bus (Ransilu Central Liner, NG-5420)
  UPDATE public.buses
  SET
    total_seats = 35,
    layout_config = jsonb_build_object(
      'rows', 10,
      'cols', 5,
      'aisleCol', 3,
      'driverSide', 'right',
      'doorRow', 1,
      'preset', 'rosa_35',
      'seats', v_seats
    )
  WHERE registration_number = 'NG-5420';
END $$;
