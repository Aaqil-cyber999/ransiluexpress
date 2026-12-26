-- Allow customers to search trips by ANY boarding/dropping point in route_stops,
-- not only the main route origin/destination.
-- Example: searching "Mawanella" -> "Colombo" returns both Gampola -> Colombo
-- and Kandy -> Colombo trips (as long as Mawanella is a boarding point on them).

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
  WITH params AS (
    SELECT
      nullif(lower(trim(COALESCE(p_origin, ''))), '') AS q_orig,
      nullif(lower(trim(COALESCE(p_destination, ''))), '') AS q_dest
  ),
  matched_routes AS (
    SELECT r.id
    FROM public.routes r
    CROSS JOIN params p
    WHERE r.is_active = true
      AND (
        p.q_orig IS NULL
        OR lower(r.origin) = p.q_orig
        OR EXISTS (
          SELECT 1 FROM public.route_stops s
          WHERE s.route_id = r.id
            AND s.is_boarding = true
            AND lower(trim(s.stop_name)) = p.q_orig
        )
      )
      AND (
        p.q_dest IS NULL
        OR lower(r.destination) = p.q_dest
        OR EXISTS (
          SELECT 1 FROM public.route_stops s
          WHERE s.route_id = r.id
            AND s.is_dropping = true
            AND lower(trim(s.stop_name)) = p.q_dest
        )
      )
      AND (
        p.q_orig IS NULL
        OR p.q_dest IS NULL
        OR (
          -- Direct route match
          lower(r.origin) = p.q_orig AND lower(r.destination) = p.q_dest
        )
        OR (
          -- Travel direction check: origin stop order must come before destination stop order
          COALESCE(
            CASE WHEN lower(r.origin) = p.q_orig THEN -1 END,
            (
              SELECT MIN(s.stop_order) FROM public.route_stops s
              WHERE s.route_id = r.id
                AND s.is_boarding = true
                AND lower(trim(s.stop_name)) = p.q_orig
            )
          )
          <
          COALESCE(
            CASE WHEN lower(r.destination) = p.q_dest THEN 999999 END,
            (
              SELECT MAX(s.stop_order) FROM public.route_stops s
              WHERE s.route_id = r.id
                AND s.is_dropping = true
                AND lower(trim(s.stop_name)) = p.q_dest
            )
          )
        )
      )
  )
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
  JOIN matched_routes mr ON mr.id = t.route_id
  JOIN public.routes r ON r.id = t.route_id
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.status IN ('scheduled', 'boarding')
    AND b.is_active = true
    AND t.departure_time > now() - interval '15 minutes'
    AND (ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])[extract(isodow FROM (t.departure_time AT TIME ZONE 'Asia/Colombo'))::int]
        = ANY(COALESCE(b.operating_days, ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[]))
    AND (p_date IS NULL OR (t.departure_time AT TIME ZONE 'Asia/Colombo')::date = p_date)
  ORDER BY t.departure_time ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 50)
  OFFSET GREATEST(p_offset, 0);
$$;

GRANT EXECUTE ON FUNCTION public.search_trips(text, text, date, integer, integer) TO anon, authenticated;
