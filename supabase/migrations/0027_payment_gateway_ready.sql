-- ============================================================================
-- RANSILU EXPRESS — Production-Ready Payment Gateway Schema & Atomic RPCs
-- Covers: all 8 payment statuses, duplicate-payment protection, server-side
--         order creation, partial/full refunds, audit trail.
-- Never stores raw card numbers or CVV.
-- Migration: 0027_payment_gateway_ready.sql
-- ============================================================================

-- 1. Extend payments status constraint to all 8 lifecycle states
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_status_check
  CHECK (status IN (
    'pending',
    'processing',
    'verified',
    'failed',
    'cancelled',
    'expired',
    'refunded',
    'partially_refunded'
  ));

-- 2. Add gateway-ready tracking columns (zero card/CVV data)
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS order_ref text UNIQUE,
  ADD COLUMN IF NOT EXISTS payment_token text,
  ADD COLUMN IF NOT EXISTS refunded_amount_lkr integer NOT NULL DEFAULT 0 CHECK (refunded_amount_lkr >= 0),
  ADD COLUMN IF NOT EXISTS failure_code text,
  ADD COLUMN IF NOT EXISTS failure_message text,
  ADD COLUMN IF NOT EXISTS session_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1;

-- 3. Prevent duplicate active/verified payments for the same booking (multi-tab, double-click, race)
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_one_verified_per_booking
  ON public.payments (booking_id)
  WHERE status = 'verified';

CREATE INDEX IF NOT EXISTS idx_payments_status_created ON public.payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order_ref ON public.payments (order_ref);

-- 4. Atomic Server-Side Payment Order Creation (Idempotent, never trusts client amount)
CREATE OR REPLACE FUNCTION public.create_payment_order(
  p_booking_id uuid,
  p_session_token text,
  p_provider text DEFAULT 'gateway_pending',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_existing public.payments%ROWTYPE;
  v_order_ref text;
  v_idem text;
  v_attempts integer;
  v_payment public.payments%ROWTYPE;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  IF v_booking.session_token IS DISTINCT FROM p_session_token THEN
    RAISE EXCEPTION 'UNAUTHORIZED_BOOKING_ACCESS';
  END IF;

  -- Already paid? Never create another charge
  IF v_booking.status = 'confirmed' OR EXISTS (
    SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified'
  ) THEN
    RAISE EXCEPTION 'ALREADY_PAID';
  END IF;

  IF v_booking.status IN ('cancelled', 'expired', 'failed') THEN
    RAISE EXCEPTION 'BOOKING_NOT_PAYABLE';
  END IF;

  -- If matching idempotency key already exists, return it cleanly (prevents double-click/refresh duplicates)
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.payments
    WHERE idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'payment_id', v_existing.id,
        'order_ref', v_existing.order_ref,
        'booking_id', v_existing.booking_id,
        'amount_lkr', v_existing.amount_lkr,
        'currency', v_existing.currency,
        'status', v_existing.status,
        'session_expires_at', v_existing.session_expires_at,
        'reused', true
      );
    END IF;
  END IF;

  -- Reuse active non-expired pending/processing session for this booking
  SELECT * INTO v_existing
  FROM public.payments
  WHERE booking_id = p_booking_id
    AND status IN ('pending', 'processing')
    AND (session_expires_at IS NULL OR session_expires_at > now())
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'payment_id', v_existing.id,
      'order_ref', v_existing.order_ref,
      'booking_id', v_existing.booking_id,
      'amount_lkr', v_existing.amount_lkr,
      'currency', v_existing.currency,
      'status', v_existing.status,
      'session_expires_at', v_existing.session_expires_at,
      'reused', true
    );
  END IF;

  -- Expire any stale pending sessions on this booking
  UPDATE public.payments
  SET status = 'expired', updated_at = now()
  WHERE booking_id = p_booking_id
    AND status = 'pending'
    AND session_expires_at IS NOT NULL
    AND session_expires_at <= now();

  SELECT COALESCE(count(*), 0)::integer + 1 INTO v_attempts
  FROM public.payments
  WHERE booking_id = p_booking_id;

  v_order_ref := 'PAY-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'idem_' || p_booking_id::text || '_' || v_attempts::text);

  INSERT INTO public.payments (
    booking_id, provider, order_ref, idempotency_key,
    amount_lkr, currency, status, attempt_number,
    session_expires_at
  )
  VALUES (
    p_booking_id,
    COALESCE(NULLIF(trim(p_provider), ''), 'gateway_pending'),
    v_order_ref,
    v_idem,
    v_booking.total_amount_lkr,
    'LKR',
    'pending',
    v_attempts,
    now() + interval '15 minutes'
  )
  RETURNING * INTO v_payment;

  RETURN jsonb_build_object(
    'payment_id', v_payment.id,
    'order_ref', v_payment.order_ref,
    'booking_id', v_payment.booking_id,
    'amount_lkr', v_payment.amount_lkr,
    'currency', v_payment.currency,
    'status', v_payment.status,
    'session_expires_at', v_payment.session_expires_at,
    'reused', false
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_payment_order(uuid, text, text, text) TO anon, authenticated;

-- 5. Admin-only Full / Partial Refund RPC with Audit Log
CREATE OR REPLACE FUNCTION public.process_payment_refund(
  p_payment_id uuid,
  p_amount_lkr integer,
  p_reason text DEFAULT 'Operator refund'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pay public.payments%ROWTYPE;
  v_new_refunded integer;
  v_next_status text;
BEGIN
  IF NOT public.is_admin_or_staff() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
  END IF;

  IF v_pay.status NOT IN ('verified', 'partially_refunded') THEN
    RAISE EXCEPTION 'PAYMENT_NOT_REFUNDABLE';
  END IF;

  IF p_amount_lkr IS NULL OR p_amount_lkr <= 0 THEN
    RAISE EXCEPTION 'INVALID_REFUND_AMOUNT';
  END IF;

  v_new_refunded := v_pay.refunded_amount_lkr + p_amount_lkr;
  IF v_new_refunded > v_pay.amount_lkr THEN
    RAISE EXCEPTION 'REFUND_EXCEEDS_PAYMENT';
  END IF;

  v_next_status := CASE WHEN v_new_refunded >= v_pay.amount_lkr THEN 'refunded' ELSE 'partially_refunded' END;

  UPDATE public.payments
  SET
    refunded_amount_lkr = v_new_refunded,
    status = v_next_status,
    updated_at = now()
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'payment_refund',
    'payments',
    p_payment_id,
    jsonb_build_object(
      'booking_id', v_pay.booking_id,
      'order_ref', v_pay.order_ref,
      'refund_amount_lkr', p_amount_lkr,
      'total_refunded_lkr', v_new_refunded,
      'status', v_next_status,
      'reason', COALESCE(p_reason, 'Operator refund')
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_pay.id,
    'status', v_pay.status,
    'refunded_amount_lkr', v_pay.refunded_amount_lkr
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.process_payment_refund(uuid, integer, text) TO authenticated;
