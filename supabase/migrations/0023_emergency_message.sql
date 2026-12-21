-- ============================================================================
-- RANSILU EXPRESS — Live Emergency Notice Banner (shown on Home page)
-- Migration: 0023_emergency_message.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.emergency_notices (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  message text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.emergency_notices (id, message, is_active)
VALUES (1, '', false)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.emergency_notices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view emergency notice" ON public.emergency_notices;
CREATE POLICY "Public can view emergency notice"
  ON public.emergency_notices
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin or staff can update emergency notice" ON public.emergency_notices;
CREATE POLICY "Admin or staff can update emergency notice"
  ON public.emergency_notices
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_staff())
  WITH CHECK (public.is_admin_or_staff());

DROP POLICY IF EXISTS "Admin or staff can insert emergency notice" ON public.emergency_notices;
CREATE POLICY "Admin or staff can insert emergency notice"
  ON public.emergency_notices
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_staff());

GRANT SELECT ON public.emergency_notices TO anon, authenticated;
GRANT INSERT, UPDATE ON public.emergency_notices TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'emergency_notices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.emergency_notices;
  END IF;
END $$;
