-- ============================================================================
-- RANSILU EXPRESS — Supabase Storage Bucket (`bus-media`) & Bus Image URL
-- Migration: 0007_supabase_storage.sql
-- ============================================================================

-- 1. Add image_url to buses
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS image_url text DEFAULT '';

-- 2. Create public-read storage bucket for bus fleet & hero photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bus-media',
  'bus-media',
  true,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

-- 3. Storage RLS Policies (Public read; Admin/Staff insert, update, delete)
DROP POLICY IF EXISTS "bus_media_public_read" ON storage.objects;
CREATE POLICY "bus_media_public_read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'bus-media');

DROP POLICY IF EXISTS "bus_media_admin_insert" ON storage.objects;
CREATE POLICY "bus_media_admin_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bus-media' AND public.is_admin_or_staff());

DROP POLICY IF EXISTS "bus_media_admin_update" ON storage.objects;
CREATE POLICY "bus_media_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'bus-media' AND public.is_admin_or_staff())
  WITH CHECK (bucket_id = 'bus-media' AND public.is_admin_or_staff());

DROP POLICY IF EXISTS "bus_media_admin_delete" ON storage.objects;
CREATE POLICY "bus_media_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'bus-media' AND public.is_admin_or_staff());

-- 4. Update search_trips to include bus_image_url
DROP FUNCTION IF EXISTS public.search_trips(text, text, date, integer, integer);
CREATE OR REPLACE FUNCTION public.search_trips(
  p_origin text DEFAULT NULL,
  p_destination text DEFAULT NULL,
  p_date date DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  trip_id uuid,
  route_id uuid,
  origin text,
  destination text,
  distance_km integer,
  estimated_duration_mins integer,
  bus_id uuid,
  bus_name text,
  bus_type text,
  bus_image_url text,
  total_seats integer,
  amenities text[],
  layout_config jsonb,
  departure_time timestamptz,
  arrival_time timestamptz,
  price_lkr integer,
  service_fee_lkr integer,
  hold_duration_seconds integer,
  status text,
  available_seats integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.id AS trip_id,
    r.id AS route_id,
    r.origin,
    r.destination,
    r.distance_km,
    r.estimated_duration_mins,
    b.id AS bus_id,
    b.name AS bus_name,
    b.bus_type,
    COALESCE(b.image_url, '') AS bus_image_url,
    b.total_seats,
    b.amenities,
    b.layout_config,
    t.departure_time,
    t.arrival_time,
    t.price_lkr,
    t.service_fee_lkr,
    t.hold_duration_seconds,
    t.status,
    GREATEST(
      0,
      b.total_seats
      - COALESCE(array_length(t.blocked_seats, 1), 0)
      - (
        SELECT count(*)::integer
        FROM public.seat_reservations sr
        WHERE sr.trip_id = t.id
          AND (
            sr.status = 'confirmed'
            OR (sr.status = 'held' AND sr.expires_at > now())
          )
      )
    ) AS available_seats
  FROM public.trips t
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.status IN ('scheduled', 'boarding')
    AND r.is_active = true
    AND b.is_active = true
    AND t.departure_time > now() - interval '15 minutes'
    AND (p_origin IS NULL OR trim(p_origin) = '' OR lower(r.origin) = lower(trim(p_origin)))
    AND (p_destination IS NULL OR trim(p_destination) = '' OR lower(r.destination) = lower(trim(p_destination)))
    AND (p_date IS NULL OR (t.departure_time AT TIME ZONE 'Asia/Colombo')::date = p_date)
  ORDER BY t.departure_time ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 50)
  OFFSET GREATEST(p_offset, 0);
$$;

GRANT EXECUTE ON FUNCTION public.search_trips(text, text, date, integer, integer) TO anon, authenticated;
