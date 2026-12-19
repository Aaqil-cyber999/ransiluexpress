-- 0013: Automatic admin notifications for new bookings and payment failures

CREATE OR REPLACE FUNCTION public.notify_admin_new_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF NEW.status = 'confirmed' THEN
    INSERT INTO public.notifications (booking_id, channel, recipient, subject, body, status, type, audience)
    VALUES (
      NEW.id,
      'in_app',
      'admin',
      'New booking ' || NEW.booking_ref,
      COALESCE(NULLIF(NEW.customer_name, ''), 'A customer') || ' booked seat(s) ' ||
        COALESCE((SELECT string_agg(sr.seat_number, ', ' ORDER BY sr.seat_number) FROM public.seat_reservations sr WHERE sr.booking_id = NEW.id AND sr.status = 'confirmed'), '—') ||
        ' · LKR ' || NEW.total_amount_lkr,
      'sent',
      'new_booking',
      'admins'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admin_new_booking ON public.bookings;
CREATE TRIGGER trg_notify_admin_new_booking
  AFTER INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_admin_new_booking();

CREATE OR REPLACE FUNCTION public.notify_admin_payment_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_ref text;
BEGIN
  SELECT booking_ref INTO v_ref FROM public.bookings WHERE id = NEW.booking_id;
  IF NEW.status = 'failed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'failed') THEN
    INSERT INTO public.notifications (booking_id, channel, recipient, subject, body, status, type, audience)
    VALUES (
      NEW.booking_id,
      'in_app',
      'admin',
      'Payment failed for ' || COALESCE(v_ref, 'booking'),
      'A ' || COALESCE(NEW.provider, 'online') || ' payment of LKR ' || NEW.amount_lkr || ' failed. Please review the booking.',
      'sent',
      'payment_failure',
      'admins'
    );
  ELSIF NEW.status = 'refunded' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'refunded') THEN
    INSERT INTO public.notifications (booking_id, channel, recipient, subject, body, status, type, audience)
    VALUES (
      NEW.booking_id,
      'in_app',
      'admin',
      'Refund processed for ' || COALESCE(v_ref, 'booking'),
      'LKR ' || NEW.amount_lkr || ' was marked as refunded' || COALESCE(' (ref ' || NULLIF(NEW.provider_tx_id, '') || ')', '') || '.',
      'sent',
      'payment_refund',
      'admins'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admin_payment_event ON public.payments;
CREATE TRIGGER trg_notify_admin_payment_event
  AFTER INSERT OR UPDATE OF status ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_admin_payment_event();
