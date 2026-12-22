-- Waiting List Queue System (additive, zero changes to existing hold/payment/booking RPCs)

CREATE TABLE IF NOT EXISTS public.trip_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  seats_needed integer NOT NULL CHECK (seats_needed BETWEEN 1 AND 10),
  queue_position integer NOT NULL,
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'offered', 'accepted', 'expired', 'cancelled')),
  offered_at timestamptz NULL,
  offer_expires_at timestamptz NULL,
  offer_token text NULL UNIQUE,
  sms_status text NOT NULL DEFAULT 'pending'
    CHECK (sms_status IN ('pending', 'sent', 'preview', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_waitlist_queue
  ON public.trip_waitlist (trip_id, status, queue_position);

CREATE INDEX IF NOT EXISTS idx_trip_waitlist_user_id
  ON public.trip_waitlist (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_trip_waitlist_offer_expires
  ON public.trip_waitlist (status, offer_expires_at)
  WHERE status = 'offered';

ALTER TABLE public.trip_waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS trip_waitlist_select_own_or_admin ON public.trip_waitlist;
CREATE POLICY trip_waitlist_select_own_or_admin
  ON public.trip_waitlist
  FOR SELECT
  TO authenticated
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin_or_staff());

DROP POLICY IF EXISTS trip_waitlist_admin_manage ON public.trip_waitlist;
CREATE POLICY trip_waitlist_admin_manage
  ON public.trip_waitlist
  FOR ALL
  TO authenticated
  USING (public.is_admin_or_staff())
  WITH CHECK (public.is_admin_or_staff());

-- 1) Customer joins the waiting list for a trip
CREATE OR REPLACE FUNCTION public.join_trip_waitlist(
  p_trip_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_seats_needed integer,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := trim(COALESCE(p_customer_name, ''));
  v_phone text := trim(COALESCE(p_customer_phone, ''));
  v_existing record;
  v_next_pos integer;
  v_row public.trip_waitlist;
BEGIN
  IF p_trip_id IS NULL THEN
    RAISE EXCEPTION 'Trip is required';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Please enter your name';
  END IF;
  IF length(regexp_replace(v_phone, '\D', '', 'g')) < 9 THEN
    RAISE EXCEPTION 'Please enter a valid mobile number';
  END IF;
  IF p_seats_needed IS NULL OR p_seats_needed < 1 OR p_seats_needed > 10 THEN
    RAISE EXCEPTION 'Seats needed must be between 1 and 10';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.trips WHERE id = p_trip_id AND status <> 'cancelled') THEN
    RAISE EXCEPTION 'Selected trip is not available';
  END IF;

  -- Prevent duplicate active waitlist entries for same phone + trip
  SELECT id, queue_position, status, seats_needed
  INTO v_existing
  FROM public.trip_waitlist
  WHERE trip_id = p_trip_id
    AND right(regexp_replace(customer_phone, '\D', '', 'g'), 9) = right(regexp_replace(v_phone, '\D', '', 'g'), 9)
    AND status IN ('waiting', 'offered')
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', v_existing.id,
      'queue_position', v_existing.queue_position,
      'status', v_existing.status,
      'seats_needed', v_existing.seats_needed,
      'already_joined', true
    );
  END IF;

  -- Serialize queue numbering per trip
  PERFORM pg_advisory_xact_lock(hashtext(p_trip_id::text));

  SELECT COALESCE(MAX(queue_position), 0) + 1
  INTO v_next_pos
  FROM public.trip_waitlist
  WHERE trip_id = p_trip_id;

  INSERT INTO public.trip_waitlist (
    trip_id, user_id, customer_name, customer_phone, seats_needed, queue_position, status
  ) VALUES (
    p_trip_id, p_user_id, v_name, v_phone, p_seats_needed, v_next_pos, 'waiting'
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'queue_position', v_row.queue_position,
    'status', v_row.status,
    'seats_needed', v_row.seats_needed,
    'already_joined', false
  );
END;
$$;

-- 2) Helper: compute currently available seats on a trip
CREATE OR REPLACE FUNCTION public.trip_available_seat_count(p_trip_id uuid)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT GREATEST(
    0,
    COALESCE(b.total_seats, 0)
    - COALESCE(array_length(t.blocked_seats, 1), 0)
    - COALESCE((
        SELECT count(*)::integer
        FROM public.seat_reservations sr
        WHERE sr.trip_id = t.id
          AND (sr.status = 'confirmed' OR (sr.status = 'held' AND sr.expires_at > now()))
      ), 0)
  )
  FROM public.trips t
  JOIN public.buses b ON b.id = t.bus_id
  WHERE t.id = p_trip_id;
$$;

-- 3) Offer freed seats to the first eligible waiting passenger (15-min window)
CREATE OR REPLACE FUNCTION public.offer_waitlist_next(p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_avail integer;
  v_next record;
  v_token text;
  v_expires timestamptz;
  v_route_label text;
BEGIN
  IF p_trip_id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('wl-' || p_trip_id::text));

  -- Don't issue a second active offer while one is already live for this trip
  IF EXISTS (
    SELECT 1 FROM public.trip_waitlist
    WHERE trip_id = p_trip_id AND status = 'offered' AND offer_expires_at > now()
  ) THEN
    RETURN jsonb_build_object('skipped', 'active_offer_exists');
  END IF;

  v_avail := COALESCE(public.trip_available_seat_count(p_trip_id), 0);
  IF v_avail <= 0 THEN
    RETURN jsonb_build_object('skipped', 'no_seats_available');
  END IF;

  SELECT *
  INTO v_next
  FROM public.trip_waitlist
  WHERE trip_id = p_trip_id
    AND status = 'waiting'
    AND seats_needed <= v_avail
  ORDER BY queue_position ASC, created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('skipped', 'no_eligible_passenger');
  END IF;

  v_token := 'wl_' || replace(gen_random_uuid()::text, '-', '');
  v_expires := now() + interval '15 minutes';

  UPDATE public.trip_waitlist
  SET status = 'offered',
      offered_at = now(),
      offer_expires_at = v_expires,
      offer_token = v_token,
      sms_status = 'pending',
      updated_at = now()
  WHERE id = v_next.id;

  SELECT r.origin || ' → ' || r.destination INTO v_route_label
  FROM public.trips t
  JOIN public.routes r ON r.id = t.route_id
  WHERE t.id = p_trip_id;

  -- Queue SMS notification record (picked up when SMS provider Edge Function is connected)
  INSERT INTO public.notifications (
    channel, type, audience, subject, body, recipient, status
  ) VALUES (
    'sms',
    'waitlist_offer',
    'customer',
    'Seat Available — 15 min to Book',
    format(
      'Good news %s! %s seat(s) opened on %s. Complete booking & payment within 15 minutes: #/trips/%s?waitlist=%s',
      v_next.customer_name, v_next.seats_needed, COALESCE(v_route_label, 'your trip'), p_trip_id, v_token
    ),
    v_next.customer_phone,
    'queued'
  );

  RETURN jsonb_build_object(
    'offered_id', v_next.id,
    'customer_name', v_next.customer_name,
    'customer_phone', v_next.customer_phone,
    'seats_needed', v_next.seats_needed,
    'queue_position', v_next.queue_position,
    'offer_token', v_token,
    'offer_expires_at', v_expires
  );
END;
$$;

-- 4) Expire overdue 15-minute offers and immediately advance to the next passenger
CREATE OR REPLACE FUNCTION public.expire_waitlist_offers(p_trip_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_expired_trip uuid;
  v_count integer := 0;
BEGIN
  FOR v_expired_trip IN
    WITH exp AS (
      UPDATE public.trip_waitlist
      SET status = 'expired',
          updated_at = now()
      WHERE status = 'offered'
        AND offer_expires_at IS NOT NULL
        AND offer_expires_at <= now()
        AND (p_trip_id IS NULL OR trip_id = p_trip_id)
      RETURNING trip_id
    )
    SELECT DISTINCT trip_id FROM exp
  LOOP
    v_count := v_count + 1;
    PERFORM public.offer_waitlist_next(v_expired_trip);
  END LOOP;

  RETURN v_count;
END;
$$;

-- 5) Look up a waitlist offer by its booking-link token
CREATE OR REPLACE FUNCTION public.get_waitlist_offer(p_offer_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.trip_waitlist;
BEGIN
  IF p_offer_token IS NULL OR trim(p_offer_token) = '' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_row
  FROM public.trip_waitlist
  WHERE offer_token = trim(p_offer_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- If overdue, expire & advance right away so link reflects true status
  IF v_row.status = 'offered' AND v_row.offer_expires_at IS NOT NULL AND v_row.offer_expires_at <= now() THEN
    PERFORM public.expire_waitlist_offers(v_row.trip_id);
    SELECT * INTO v_row FROM public.trip_waitlist WHERE id = v_row.id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'trip_id', v_row.trip_id,
    'customer_name', v_row.customer_name,
    'seats_needed', v_row.seats_needed,
    'queue_position', v_row.queue_position,
    'status', v_row.status,
    'offered_at', v_row.offered_at,
    'offer_expires_at', v_row.offer_expires_at,
    'seconds_left', GREATEST(0, COALESCE(floor(extract(epoch FROM (v_row.offer_expires_at - now())))::integer, 0))
  );
END;
$$;

-- 6) Mark offer accepted after booking succeeds
CREATE OR REPLACE FUNCTION public.mark_waitlist_accepted(p_offer_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_offer_token IS NULL OR trim(p_offer_token) = '' THEN
    RETURN;
  END IF;
  UPDATE public.trip_waitlist
  SET status = 'accepted',
      updated_at = now()
  WHERE offer_token = trim(p_offer_token)
    AND status = 'offered';
END;
$$;

-- 7) Trigger: whenever a confirmed booking is cancelled, offer the seat to the first eligible waiting passenger
CREATE OR REPLACE FUNCTION public.trg_on_confirmed_booking_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'confirmed' AND NEW.status = 'cancelled' THEN
    PERFORM public.offer_waitlist_next(NEW.trip_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_cancelled_waitlist ON public.bookings;
CREATE TRIGGER trg_booking_cancelled_waitlist
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  WHEN (OLD.status = 'confirmed' AND NEW.status = 'cancelled')
  EXECUTE FUNCTION public.trg_on_confirmed_booking_cancelled();

-- Grants (strictly minimal!)
REVOKE ALL ON FUNCTION public.offer_waitlist_next(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_waitlist_offers(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.offer_waitlist_next(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_waitlist_offers(uuid) TO service_role;

GRANT EXECUTE ON FUNCTION public.join_trip_waitlist(uuid, text, text, integer, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_waitlist_offer(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_waitlist_accepted(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trip_available_seat_count(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
