import { getAdminClient } from './cors.ts';

export type BookingEmailType =
  | 'booking_confirmation'
  | 'payment_confirmation'
  | 'booking_cancellation';

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_SENDER_EMAIL = 'noreply@ransiluexpress.lk';
const DEFAULT_SENDER_NAME = 'Ransilu Express';
const DEFAULT_SITE_URL = 'https://ransiluexpress.lk';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLkr(amount: number): string {
  return `LKR ${Math.round(amount).toLocaleString('en-LK')}`;
}

export interface BrevoSendResult {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
  messageId?: string;
}

interface BookingEmailContext {
  bookingRef: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  totalAmountLkr: number;
  serviceFeeLkr: number;
  subtotalLkr: number;
  status: string;
  seatNumbers: string[];
  routeLabel: string;
  departureDate: string;
  departureTime: string;
  verifiedPaymentTxId: string | null;
  verifiedPaymentAmountLkr: number | null;
}

async function loadBookingEmailContext(bookingId: string): Promise<BookingEmailContext | null> {
  const admin = getAdminClient();

  const { data: booking, error } = await admin
    .from('bookings')
    .select(
      'id, booking_ref, status, customer_name, customer_phone, customer_email, subtotal_lkr, service_fee_lkr, total_amount_lkr, trip_id'
    )
    .eq('id', bookingId)
    .single();

  if (error || !booking) return null;

  const [{ data: trip }, { data: seats }, { data: payment }] = await Promise.all([
    admin
      .from('trips')
      .select('departure_time, route:routes(origin, destination)')
      .eq('id', booking.trip_id)
      .maybeSingle(),
    admin
      .from('seat_reservations')
      .select('seat_number, status')
      .eq('booking_id', booking.id)
      .order('seat_number', { ascending: true }),
    admin
      .from('payments')
      .select('status, provider_tx_id, amount_lkr')
      .eq('booking_id', booking.id)
      .eq('status', 'verified')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const routeObj = trip?.route as { origin?: string; destination?: string } | null;
  const routeLabel =
    routeObj?.origin && routeObj?.destination
      ? `${routeObj.origin} → ${routeObj.destination}`
      : 'Ransilu Express Intercity';

  let departureDate = '';
  let departureTime = '';
  if (trip?.departure_time) {
    const dt = new Date(String(trip.departure_time));
    if (!Number.isNaN(dt.getTime())) {
      departureDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Colombo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(dt);
      departureTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(dt);
    }
  }

  const seatNumbers = Array.from(
    new Set(
      (seats ?? [])
        .filter((s) => booking.status === 'cancelled' || s.status === 'confirmed' || s.status === 'held')
        .map((s) => String(s.seat_number))
    )
  );

  return {
    bookingRef: booking.booking_ref,
    customerName: booking.customer_name || 'Valued Passenger',
    customerEmail: (booking.customer_email || '').trim(),
    customerPhone: booking.customer_phone || '',
    totalAmountLkr: Number(booking.total_amount_lkr || 0),
    serviceFeeLkr: Number(booking.service_fee_lkr || 0),
    subtotalLkr: Number(booking.subtotal_lkr || 0),
    status: String(booking.status || ''),
    seatNumbers,
    routeLabel,
    departureDate,
    departureTime,
    verifiedPaymentTxId: payment?.provider_tx_id ?? null,
    verifiedPaymentAmountLkr: payment?.amount_lkr != null ? Number(payment.amount_lkr) : null,
  };
}

function renderEmailShell(title: string, badge: string, badgeColor: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="background:#022B3A;padding:22px 24px;color:#ffffff;">
        <div style="font-size:18px;font-weight:800;letter-spacing:0.3px;">Ransilu Express</div>
        <div style="font-size:12px;color:#bfdbf7;margin-top:2px;">Official Intercity Bus Booking · Sri Lanka</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${badgeColor};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">${escapeHtml(badge)}</span>
        <h1 style="font-size:20px;margin:12px 0 14px;color:#022B3A;">${escapeHtml(title)}</h1>
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;line-height:1.5;">
        <div>Need help? Reply to support@ransiluexpress.lk or call +94 11 234 5678.</div>
        <div style="margin-top:4px;">Please arrive at the bus stop 15 minutes before departure.</div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildEmailContent(
  type: BookingEmailType,
  ctx: BookingEmailContext,
  reason?: string
): { subject: string; htmlContent: string; textContent: string } {
  const siteUrl = (Deno.env.get('PUBLIC_SITE_URL') || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const ticketUrl = `${siteUrl}/#/verify/${encodeURIComponent(ctx.bookingRef)}`;
  const seatsLabel = ctx.seatNumbers.length > 0 ? ctx.seatNumbers.join(', ') : 'Assigned on ticket';
  const amountPaid = ctx.verifiedPaymentAmountLkr ?? ctx.totalAmountLkr;

  const detailsTable = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;font-size:13px;">
      <tr><td style="padding:9px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Booking Ref</td><td style="padding:9px 12px;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(ctx.bookingRef)}</td></tr>
      <tr><td style="padding:9px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Route</td><td style="padding:9px 12px;font-weight:600;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(ctx.routeLabel)}</td></tr>
      ${ctx.departureDate ? `<tr><td style="padding:9px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Departure</td><td style="padding:9px 12px;font-weight:600;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(ctx.departureDate)} ${escapeHtml(ctx.departureTime)}</td></tr>` : ''}
      <tr><td style="padding:9px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Seat(s)</td><td style="padding:9px 12px;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(seatsLabel)}</td></tr>
      ${ctx.verifiedPaymentTxId ? `<tr><td style="padding:9px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Payment Ref</td><td style="padding:9px 12px;font-weight:600;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(ctx.verifiedPaymentTxId)}</td></tr>` : ''}
      <tr><td style="padding:10px 12px;color:#022B3A;font-weight:700;background:#f8fafc;">Total</td><td style="padding:10px 12px;color:#022B3A;font-weight:800;text-align:right;background:#f8fafc;">${escapeHtml(formatLkr(amountPaid))}</td></tr>
    </table>
  `;

  if (type === 'booking_cancellation') {
    const bodyHtml = `
      <p style="font-size:14px;line-height:1.6;margin:0 0 12px;">Hi ${escapeHtml(ctx.customerName)}, your booking <strong>${escapeHtml(ctx.bookingRef)}</strong> has been cancelled.</p>
      ${reason ? `<p style="font-size:13px;color:#475569;margin:0 0 12px;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ''}
      ${detailsTable}
      <p style="font-size:12px;color:#64748b;line-height:1.5;margin:14px 0 0;">Refunds (when eligible — up to 3 hours before departure) are processed to your original payment method. Please keep your booking reference handy.</p>
    `;
    return {
      subject: `Booking Cancelled — ${ctx.bookingRef} | Ransilu Express`,
      htmlContent: renderEmailShell('Your booking has been cancelled', 'Cancelled', '#dc2626', bodyHtml),
      textContent: `Hi ${ctx.customerName},\nYour Ransilu Express booking ${ctx.bookingRef} (${ctx.routeLabel}, ${ctx.departureDate} ${ctx.departureTime}) has been cancelled.\n${reason ? `Reason: ${reason}\n` : ''}Seats: ${seatsLabel}\nSupport: support@ransiluexpress.lk`,
    };
  }

  const isPaymentReceipt = type === 'payment_confirmation';
  const title = isPaymentReceipt ? 'Payment received & confirmed' : 'Your booking & e-ticket are confirmed!';
  const badge = isPaymentReceipt ? 'Payment Confirmed' : 'Confirmed · Paid';
  const subject = isPaymentReceipt
    ? `Payment Confirmed — ${ctx.bookingRef} | Ransilu Express`
    : `Booking Confirmed & E-Ticket — ${ctx.bookingRef} | Ransilu Express`;

  const bodyHtml = `
    <p style="font-size:14px;line-height:1.6;margin:0 0 12px;">Hi ${escapeHtml(ctx.customerName)}, thank you for booking with Ransilu Express! Your payment has been verified and your seat(s) are confirmed.</p>
    ${detailsTable}
    <div style="text-align:center;margin:20px 0;">
      <a href="${escapeHtml(ticketUrl)}" style="display:inline-block;padding:12px 24px;background:#1F7A8C;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;border-radius:8px;">View Digital E-Ticket</a>
    </div>
    <p style="font-size:11px;color:#64748b;line-height:1.5;margin:14px 0 0;border-top:1px dashed #cbd5e1;padding-top:10px;">
      • Please arrive at the bus stop 15 minutes before departure.<br/>
      • Carrying illegal drugs, weapons, or banned items is strictly prohibited.<br/>
      • Refund available up to 3 hours before departure.
    </p>
  `;

  return {
    subject,
    htmlContent: renderEmailShell(title, badge, '#15803d', bodyHtml),
    textContent: `Hi ${ctx.customerName},\nYour Ransilu Express payment is verified and booking ${ctx.bookingRef} is confirmed!\nRoute: ${ctx.routeLabel}\nDeparture: ${ctx.departureDate} ${ctx.departureTime}\nSeat(s): ${seatsLabel}\nTotal Paid: ${formatLkr(amountPaid)}\nView E-Ticket: ${ticketUrl}`,
  };
}

/**
 * Sends a transactional email via Brevo API.
 * Strictly enforces: confirmation / e-ticket / payment confirmation emails
 * are ONLY sent when the booking is confirmed AND a verified payment exists.
 */
export async function sendBookingEmail(
  bookingId: string,
  type: BookingEmailType,
  options?: { reason?: string }
): Promise<BrevoSendResult> {
  const apiKey = Deno.env.get('BREVO_API_KEY');
  if (!apiKey) {
    return { sent: false, skipped: true, reason: 'BREVO_API_KEY not configured' };
  }

  const ctx = await loadBookingEmailContext(bookingId);
  if (!ctx) {
    return { sent: false, skipped: true, reason: 'Booking not found' };
  }
  if (!ctx.customerEmail || !ctx.customerEmail.includes('@')) {
    return { sent: false, skipped: true, reason: 'No valid customer email on booking' };
  }

  // Enforce strict rule: ONLY send confirmation/e-ticket/payment emails after payment is verified.
  if (type === 'booking_confirmation' || type === 'payment_confirmation') {
    if (ctx.status !== 'confirmed') {
      return { sent: false, skipped: true, reason: `Booking status is '${ctx.status}', not 'confirmed'` };
    }
    if (!ctx.verifiedPaymentTxId) {
      return { sent: false, skipped: true, reason: 'No verified payment found for this booking' };
    }
  } else if (type === 'booking_cancellation') {
    if (ctx.status !== 'cancelled') {
      return { sent: false, skipped: true, reason: `Booking status is '${ctx.status}', not 'cancelled'` };
    }
  }

  const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL') || DEFAULT_SENDER_EMAIL;
  const senderName = Deno.env.get('BREVO_SENDER_NAME') || DEFAULT_SENDER_NAME;
  const { subject, htmlContent, textContent } = buildEmailContent(type, ctx, options?.reason);

  const response = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: ctx.customerEmail, name: ctx.customerName }],
      subject,
      htmlContent,
      textContent,
      tags: ['ransilu-express', type],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    return { sent: false, reason: `Brevo API error (${response.status}): ${errText.slice(0, 200)}` };
  }

  const result = await response.json().catch(() => ({}));
  return { sent: true, messageId: result?.messageId };
}
