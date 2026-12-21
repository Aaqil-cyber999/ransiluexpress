-- Seat holds now last 10 minutes (600s) instead of 5 minutes (300s).
-- hold_seats already reads trips.hold_duration_seconds, so only the column
-- default and existing trips need updating.

ALTER TABLE public.trips
  ALTER COLUMN hold_duration_seconds SET DEFAULT 600;

UPDATE public.trips
SET hold_duration_seconds = 600
WHERE hold_duration_seconds <> 600;

NOTIFY pgrst, 'reload schema';
