-- Increase seat hold duration from 10 minutes (600s) to 15 minutes (900s).
-- hold_seats reads trips.hold_duration_seconds, so updating the column default
-- and existing trips applies cleanly across the entire platform.

ALTER TABLE public.trips
  ALTER COLUMN hold_duration_seconds SET DEFAULT 900;

UPDATE public.trips
SET hold_duration_seconds = 900
WHERE hold_duration_seconds <> 900;

NOTIFY pgrst, 'reload schema';
