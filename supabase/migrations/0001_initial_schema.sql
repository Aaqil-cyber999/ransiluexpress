-- ============================================================================
-- RANSILU EXPRESS — Initial Relational Schema & Row Level Security
-- Migration: 0001_initial_schema.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (linked 1:1 to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text DEFAULT '',
  email text DEFAULT '',
  role text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'staff', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- Auto-create profile on signup; NEVER trust user_metadata for role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper to check admin/staff role safely without trusting user_metadata
CREATE OR REPLACE FUNCTION public.is_admin_or_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('admin', 'staff')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. ROUTES & STOPS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin text NOT NULL,
  destination text NOT NULL,
  distance_km integer CHECK (distance_km IS NULL OR distance_km > 0),
  estimated_duration_mins integer CHECK (estimated_duration_mins IS NULL OR estimated_duration_mins > 0),
  is_popular boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_origin_dest_diff CHECK (lower(trim(origin)) <> lower(trim(destination)))
);

CREATE INDEX IF NOT EXISTS idx_routes_origin_dest ON public.routes (lower(origin), lower(destination)) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  stop_name text NOT NULL,
  stop_order integer NOT NULL CHECK (stop_order >= 0),
  offset_mins integer NOT NULL DEFAULT 0 CHECK (offset_mins >= 0),
  is_boarding boolean NOT NULL DEFAULT true,
  is_dropping boolean NOT NULL DEFAULT true,
  UNIQUE (route_id, stop_order)
);

CREATE INDEX IF NOT EXISTS idx_route_stops_route_id ON public.route_stops(route_id);

-- ----------------------------------------------------------------------------
-- 3. BUSES & SEAT LAYOUT CONFIGURATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.buses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  registration_number text NOT NULL UNIQUE,
  bus_type text NOT NULL CHECK (bus_type IN ('Super Luxury', 'Luxury', 'Semi-Luxury', 'Express', 'Sleeper')),
  total_seats integer NOT NULL CHECK (total_seats > 0 AND total_seats <= 80),
  -- layout_config JSONB: { rows: number, leftCols: number, rightCols: number, rearSeats: number, doorRow: number, seats: [{ number, row, col, side, type }] }
  layout_config jsonb NOT NULL,
  amenities text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. TRIPS & SCHEDULES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.routes(id) ON DELETE RESTRICT,
  bus_id uuid NOT NULL REFERENCES public.buses(id) ON DELETE RESTRICT,
  departure_time timestamptz NOT NULL,
  arrival_time timestamptz,
  price_lkr integer NOT NULL CHECK (price_lkr > 0),
  service_fee_lkr integer NOT NULL DEFAULT 0 CHECK (service_fee_lkr >= 0),
  hold_duration_seconds integer NOT NULL DEFAULT 300 CHECK (hold_duration_seconds BETWEEN 60 AND 1800),
  blocked_seats text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'boarding', 'departed', 'cancelled', 'completed')),
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_trip_times CHECK (arrival_time IS NULL OR arrival_time > departure_time)
);

CREATE INDEX IF NOT EXISTS idx_trips_route_departure ON public.trips(route_id, departure_time) WHERE status IN ('scheduled', 'boarding');
CREATE INDEX IF NOT EXISTS idx_trips_departure ON public.trips(departure_time) WHERE status IN ('scheduled', 'boarding');
CREATE INDEX IF NOT EXISTS idx_trips_bus_id ON public.trips(bus_id);

-- ----------------------------------------------------------------------------
-- 5. BOOKINGS (State Machine)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_ref text NOT NULL UNIQUE,
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  session_token text NOT NULL,
  boarding_stop text DEFAULT '',
  dropping_stop text DEFAULT '',
  customer_name text NOT NULL DEFAULT '',
  customer_phone text NOT NULL DEFAULT '',
  customer_email text NOT NULL DEFAULT '',
  subtotal_lkr integer NOT NULL DEFAULT 0 CHECK (subtotal_lkr >= 0),
  service_fee_lkr integer NOT NULL DEFAULT 0 CHECK (service_fee_lkr >= 0),
  total_amount_lkr integer NOT NULL DEFAULT 0 CHECK (total_amount_lkr >= 0),
  status text NOT NULL DEFAULT 'held' CHECK (
    status IN (
      'selecting',
      'held',
      'passenger_pending',
      'awaiting_payment',
      'payment_verifying',
      'confirmed',
      'failed',
      'expired',
      'cancelled'
    )
  ),
  hold_expires_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON public.bookings(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_trip_id ON public.bookings(trip_id);
CREATE INDEX IF NOT EXISTS idx_bookings_session_token ON public.bookings(session_token);
CREATE INDEX IF NOT EXISTS idx_bookings_status_expires ON public.bookings(status, hold_expires_at) WHERE status IN ('held', 'passenger_pending', 'awaiting_payment');

-- ----------------------------------------------------------------------------
-- 6. SEAT RESERVATIONS (Atomic Concurrency Protection)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seat_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  seat_number text NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'confirmed', 'released', 'expired', 'cancelled')),
  passenger_name text NOT NULL DEFAULT '',
  passenger_gender text CHECK (passenger_gender IS NULL OR passenger_gender IN ('male', 'female')),
  passenger_age integer CHECK (passenger_age IS NULL OR (passenger_age >= 0 AND passenger_age <= 120)),
  price_lkr integer NOT NULL CHECK (price_lkr > 0),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- CRITICAL CONCURRENCY GUARD:
-- Prevents ANY two active ('held' or 'confirmed') reservations for the same (trip_id, seat_number).
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_seat_reservation
  ON public.seat_reservations (trip_id, seat_number)
  WHERE status IN ('held', 'confirmed');

CREATE INDEX IF NOT EXISTS idx_seat_res_booking_id ON public.seat_reservations(booking_id);
CREATE INDEX IF NOT EXISTS idx_seat_res_trip_status ON public.seat_reservations(trip_id, status);

-- ----------------------------------------------------------------------------
-- 7. PAYMENTS (Modular, Idempotent)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'manual_or_pending',
  provider_tx_id text UNIQUE,
  idempotency_key text UNIQUE,
  amount_lkr integer NOT NULL CHECK (amount_lkr >= 0),
  currency text NOT NULL DEFAULT 'LKR',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'failed', 'cancelled', 'refunded')),
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON public.payments(booking_id);

-- ----------------------------------------------------------------------------
-- 8. BOOKING HISTORY & AUDIT LOGS & NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_history_booking_id ON public.booking_history(booking_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp', 'in_app')),
  recipient text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seat_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES: users read/update own (cannot escalate role); admins read all
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.is_admin_or_staff());

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (
    id = (SELECT auth.uid())
    AND role = (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()))
  );

-- ROUTES & ROUTE STOPS: public read active; admin manage
CREATE POLICY "routes_public_read" ON public.routes
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_staff());

CREATE POLICY "routes_admin_all" ON public.routes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "route_stops_public_read" ON public.route_stops
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "route_stops_admin_all" ON public.route_stops
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- BUSES: public read active; admin manage
CREATE POLICY "buses_public_read" ON public.buses
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_staff());

CREATE POLICY "buses_admin_all" ON public.buses
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TRIPS: public read scheduled/boarding; admin/staff manage
CREATE POLICY "trips_public_read" ON public.trips
  FOR SELECT TO anon, authenticated
  USING (status IN ('scheduled', 'boarding') OR public.is_admin_or_staff());

CREATE POLICY "trips_admin_all" ON public.trips
  FOR ALL TO authenticated
  USING (public.is_admin_or_staff())
  WITH CHECK (public.is_admin_or_staff());

-- BOOKINGS: customers read ONLY their own bookings; admin/staff read all
-- Direct INSERT/UPDATE/DELETE by clients is blocked — all mutations go through Edge Functions / RPCs!
CREATE POLICY "bookings_select_own_or_admin" ON public.bookings
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin_or_staff());

-- SEAT RESERVATIONS: customers read ONLY their own booking's seat reservations; admin/staff read all
-- Public seat availability is served via get_trip_seat_map() RPC without exposing PII!
CREATE POLICY "seat_reservations_select_own_or_admin" ON public.seat_reservations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = seat_reservations.booking_id
        AND (b.user_id = (SELECT auth.uid()) OR public.is_admin_or_staff())
    )
  );

-- PAYMENTS: customers read ONLY their own booking's payments; admin/staff read all
CREATE POLICY "payments_select_own_or_admin" ON public.payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = payments.booking_id
        AND (b.user_id = (SELECT auth.uid()) OR public.is_admin_or_staff())
    )
  );

-- BOOKING HISTORY: customers read ONLY their own; admin/staff read all
CREATE POLICY "booking_history_select_own_or_admin" ON public.booking_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_history.booking_id
        AND (b.user_id = (SELECT auth.uid()) OR public.is_admin_or_staff())
    )
  );

-- NOTIFICATIONS: users read own; admin read all
CREATE POLICY "notifications_select_own_or_admin" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin_or_staff());

-- AUDIT LOGS: admin only
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Explicit Data API grants (read-only on public catalog + own records; mutations via RPC/Edge Functions)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.routes, public.route_stops, public.buses, public.trips TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.bookings, public.seat_reservations, public.payments, public.booking_history, public.notifications TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.routes, public.route_stops, public.buses, public.trips TO authenticated;
