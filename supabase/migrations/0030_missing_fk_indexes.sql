-- Add missing leading indexes on foreign-key columns (partial where nullable to avoid bloat)
-- Zero changes to booking, payment, seat reservation, or RLS logic.

CREATE INDEX IF NOT EXISTS idx_bookings_rescheduled_from_trip_id
  ON public.bookings (rescheduled_from_trip_id)
  WHERE rescheduled_from_trip_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_booking_history_actor_id
  ON public.booking_history (actor_id)
  WHERE actor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_booking_id
  ON public.notifications (booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_created_by
  ON public.notifications (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs (actor_id)
  WHERE actor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_app_settings_updated_by
  ON public.app_settings (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_emergency_notices_updated_by
  ON public.emergency_notices (updated_by)
  WHERE updated_by IS NOT NULL;
