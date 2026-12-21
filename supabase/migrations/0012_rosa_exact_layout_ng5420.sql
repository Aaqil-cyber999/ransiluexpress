-- ============================================================================
-- RANSILU EXPRESS — Exact Mitsubishi Rosa Layout (25 regular + 7 jump = 32)
-- Matches user diagram:
--   Row 1: [25]  [ ]   [ ]   [Driver]
--   Row 2: [ ]   [J1]  [2]   [1]
--   Row 3: [5]   [J2]  [4]   [3]
--   Row 4: [8]   [J3]  [7]   [6]
--   Row 5: [11]  [J4]  [10]  [9]
--   Row 6: [14]  [J5]  [13]  [12]
--   Row 7: [17]  [J6]  [16]  [15]
--   Row 8: [20]  [J7]  [19]  [18]
--   Row 9: [24]  [23]  [22]  [21]
-- Migration: 0012_rosa_exact_layout_ng5420.sql
-- ============================================================================

UPDATE public.buses
SET
  total_seats = 32,
  layout_config = '{
    "rows": 9,
    "cols": 4,
    "aisleCol": 2,
    "driverSide": "right",
    "doorRow": 2,
    "preset": "rosa_35",
    "seats": [
      { "number": "25", "row": 1, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J1", "row": 2, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "2",  "row": 2, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "1",  "row": 2, "col": 4, "side": "right", "type": "window"  },
      { "number": "5",  "row": 3, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J2", "row": 3, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "4",  "row": 3, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "3",  "row": 3, "col": 4, "side": "right", "type": "window"  },
      { "number": "8",  "row": 4, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J3", "row": 4, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "7",  "row": 4, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "6",  "row": 4, "col": 4, "side": "right", "type": "window"  },
      { "number": "11", "row": 5, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J4", "row": 5, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "10", "row": 5, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "9",  "row": 5, "col": 4, "side": "right", "type": "window"  },
      { "number": "14", "row": 6, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J5", "row": 6, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "13", "row": 6, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "12", "row": 6, "col": 4, "side": "right", "type": "window"  },
      { "number": "17", "row": 7, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J6", "row": 7, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "16", "row": 7, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "15", "row": 7, "col": 4, "side": "right", "type": "window"  },
      { "number": "20", "row": 8, "col": 1, "side": "left",  "type": "window"  },
      { "number": "J7", "row": 8, "col": 2, "side": "aisle", "type": "jumping" },
      { "number": "19", "row": 8, "col": 3, "side": "right", "type": "aisle"   },
      { "number": "18", "row": 8, "col": 4, "side": "right", "type": "window"  },
      { "number": "24", "row": 9, "col": 1, "side": "rear",  "type": "window"  },
      { "number": "23", "row": 9, "col": 2, "side": "rear",  "type": "middle"  },
      { "number": "22", "row": 9, "col": 3, "side": "rear",  "type": "middle"  },
      { "number": "21", "row": 9, "col": 4, "side": "rear",  "type": "window"  }
    ]
  }'::jsonb
WHERE registration_number = 'NG-5420';
