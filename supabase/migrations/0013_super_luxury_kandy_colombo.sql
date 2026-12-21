-- ============================================================================
-- RANSILU EXPRESS — Super Luxury 45-Seat Layout (37 regular + 8 jump = 45)
-- Applied to Kandy <-> Colombo bus: Ransilu Gold Liner (ND-4582)
-- Matches user diagram:
--   DOOR        front        Driver
--   Row 1: [4]  [3]  [J1] [2]  [1]
--   Row 2: [8]  [7]  [J2] [6]  [5]
--   Row 3: [12] [11] [J3] [10] [9]
--   Row 4: [16] [15] [J4] [14] [13]
--   Row 5: [20] [19] [J5] [18] [17]
--   Row 6: [24] [23] [J6] [22] [21]
--   Row 7: [28] [27] [J7] [26] [25]
--   Row 8: [32] [31] [J8] [30] [29]
--   Row 9: [37] [36] [35] [34] [33]
-- Migration: 0013_super_luxury_kandy_colombo.sql
-- ============================================================================

DO $$
DECLARE
  v_seats jsonb := '[]'::jsonb;
  v_r integer;
  v_base integer;
BEGIN
  -- Rows 1-8
  FOR v_r IN 1..8 LOOP
    v_base := (v_r - 1) * 4;
    v_seats := v_seats || jsonb_build_array(
      jsonb_build_object('number', (v_base + 4)::text, 'row', v_r, 'col', 1, 'side', 'left',  'type', 'window'),
      jsonb_build_object('number', (v_base + 3)::text, 'row', v_r, 'col', 2, 'side', 'left',  'type', 'aisle'),
      jsonb_build_object('number', 'J' || v_r::text,   'row', v_r, 'col', 3, 'side', 'aisle', 'type', 'jumping'),
      jsonb_build_object('number', (v_base + 2)::text, 'row', v_r, 'col', 4, 'side', 'right', 'type', 'aisle'),
      jsonb_build_object('number', (v_base + 1)::text, 'row', v_r, 'col', 5, 'side', 'right', 'type', 'window')
    );
  END LOOP;

  -- Row 9 (rear bench): 37, 36, 35, 34, 33
  v_seats := v_seats || jsonb_build_array(
    jsonb_build_object('number', '37', 'row', 9, 'col', 1, 'side', 'rear', 'type', 'window'),
    jsonb_build_object('number', '36', 'row', 9, 'col', 2, 'side', 'rear', 'type', 'middle'),
    jsonb_build_object('number', '35', 'row', 9, 'col', 3, 'side', 'rear', 'type', 'middle'),
    jsonb_build_object('number', '34', 'row', 9, 'col', 4, 'side', 'rear', 'type', 'middle'),
    jsonb_build_object('number', '33', 'row', 9, 'col', 5, 'side', 'rear', 'type', 'window')
  );

  UPDATE public.buses
  SET
    total_seats = 45,
    bus_type = 'Super Luxury',
    layout_config = jsonb_build_object(
      'rows', 9,
      'cols', 5,
      'aisleCol', 3,
      'driverSide', 'right',
      'doorRow', 1,
      'preset', 'super_luxury_45',
      'seats', v_seats
    )
  WHERE registration_number = 'ND-4582';
END $$;
