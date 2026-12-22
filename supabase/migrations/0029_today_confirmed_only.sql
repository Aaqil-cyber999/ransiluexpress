-- Update admin_get_dashboard() so todays_bookings counts only confirmed bookings created today (Colombo)

DO $$
DECLARE
  v_def text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO v_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'admin_get_dashboard';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'admin_get_dashboard not found';
  END IF;

  v_updated := replace(
    v_def,
    'count(*) FILTER (WHERE created_at >= v_day_start)',
    'count(*) FILTER (WHERE created_at >= v_day_start AND status = ''confirmed'')'
  );

  EXECUTE v_updated;
END;
$$;

NOTIFY pgrst, 'reload schema';
