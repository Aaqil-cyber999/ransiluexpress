/**
 * Ransilu Express — Centralized Payment Lifecycle & Error Handling
 * Ready for PayHere / WebXPay / Stripe / any card gateway.
 * Zero raw card numbers or CVV are ever handled or stored here.
 */

export type PaymentLifecycleStatus =
  | 'pending'
  | 'processing'
  | 'verified'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded'
  | 'partially_refunded';

export interface PaymentStatusMeta {
  label: string;
  description: string;
  badgeCls: string;
  allowRetry: boolean;
  showSpinner: boolean;
}

export const PAYMENT_STATUS_META: Record<PaymentLifecycleStatus, PaymentStatusMeta> = {
  pending: {
    label: 'Pending',
    description: 'Waiting for payment confirmation from the bank gateway.',
    badgeCls: 'border-amber-200 bg-amber-50 text-amber-800',
    allowRetry: false,
    showSpinner: true,
  },
  processing: {
    label: 'Processing',
    description: 'Your payment is being securely authorized. Please do not refresh or press back.',
    badgeCls: 'border-sky-200 bg-sky-50 text-sky-800',
    allowRetry: false,
    showSpinner: true,
  },
  verified: {
    label: 'Card Paid',
    description: 'Payment confirmed and booking secured.',
    badgeCls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    allowRetry: false,
    showSpinner: false,
  },
  failed: {
    label: 'Failed',
    description: 'Payment could not be completed. No seat was charged.',
    badgeCls: 'border-red-200 bg-red-50 text-red-700',
    allowRetry: true,
    showSpinner: false,
  },
  cancelled: {
    label: 'Cancelled',
    description: 'Payment was cancelled before completion. You can retry safely.',
    badgeCls: 'border-slate-200 bg-slate-100 text-slate-700',
    allowRetry: true,
    showSpinner: false,
  },
  expired: {
    label: 'Expired',
    description: 'Payment session expired. Start a new payment to book available seats.',
    badgeCls: 'border-orange-200 bg-orange-50 text-orange-800',
    allowRetry: true,
    showSpinner: false,
  },
  refunded: {
    label: 'Refunded',
    description: 'Full payment amount has been refunded to the original card.',
    badgeCls: 'border-purple-200 bg-purple-50 text-purple-800',
    allowRetry: false,
    showSpinner: false,
  },
  partially_refunded: {
    label: 'Partially Refunded',
    description: 'A partial refund has been issued for this booking.',
    badgeCls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    allowRetry: false,
    showSpinner: false,
  },
};

export function getPaymentStatusMeta(status?: string | null): PaymentStatusMeta {
  const key = (status || 'pending') as PaymentLifecycleStatus;
  return PAYMENT_STATUS_META[key] || PAYMENT_STATUS_META.pending;
}

const PAYMENT_ERROR_MESSAGES: Record<string, string> = {
  ALREADY_PAID: 'This booking has already been paid. Check My Bookings for your ticket.',
  BOOKING_NOT_PAYABLE: 'This booking is cancelled or expired. Please choose seats again.',
  UNAUTHORIZED_BOOKING_ACCESS: 'Session expired for this booking. Please reopen from My Bookings.',
  HOLD_EXPIRED: 'Your seat hold expired before payment finished. Please select seats again.',
  INSUFFICIENT_FUNDS: 'Insufficient balance on your card. Please try another card.',
  INVALID_CARD: 'Invalid card details. Please check your card number, expiry, and CVV.',
  EXPIRED_CARD: 'Your card has expired. Please use a valid card.',
  INVALID_CVV: 'Incorrect CVV security code. Please check the back of your card.',
  CARD_DECLINED: 'Your bank declined the transaction. Contact your bank or try another card.',
  AUTH_DECLINED: 'Payment authorization was declined by your bank.',
  GATEWAY_UNAVAILABLE: 'Payment gateway is temporarily unavailable. Please try again shortly.',
  TIMEOUT: 'Payment timed out. If money was deducted, please wait 5 minutes before retrying.',
  NETWORK_ERROR: 'Internet connection lost during payment. Do not retry if money was deducted.',
  DUPLICATE_PAYMENT: 'A payment request for this booking is already in progress.',
  AMOUNT_MISMATCH: 'Payment amount did not match the booking total and was rejected.',
  CURRENCY_MISMATCH: 'Only LKR payments are accepted.',
  INVALID_SIGNATURE: 'Payment verification failed due to an invalid security signature.',
};

export function formatPaymentError(codeOrMessage?: string | null): string {
  if (!codeOrMessage) return 'Unable to process payment right now. Please try again.';
  const upper = codeOrMessage.trim().toUpperCase();
  return PAYMENT_ERROR_MESSAGES[upper] || codeOrMessage;
}

/**
 * Generates or reuses a stable idempotency key per booking checkout session
 * so double-clicks, refreshes, or back/forward navigation cannot create duplicate orders.
 */
export function getOrCreatePaymentIdempotencyKey(bookingId: string): string {
  const storageKey = `ransilu_pay_idem_${bookingId}`;
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const created = `pay_${bookingId}_${crypto.randomUUID()}`;
    sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return `pay_${bookingId}_${Date.now()}`;
  }
}

export function clearPaymentIdempotencyKey(bookingId: string): void {
  try {
    sessionStorage.removeItem(`ransilu_pay_idem_${bookingId}`);
  } catch {
    // ignore storage error
  }
}
