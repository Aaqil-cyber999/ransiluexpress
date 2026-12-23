import { sendBookingEmail, type BookingEmailType } from '../_shared/brevo.ts';
import { corsHeaders, getAdminClient, getOptionalUserId, jsonResponse } from '../_shared/cors.ts';

const ALLOWED_TYPES: BookingEmailType[] = [
  'booking_confirmation',
  'payment_confirmation',
  'booking_cancellation',
];

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const { bookingId, type, reason, sessionToken } = body ?? {};

    if (!bookingId || typeof bookingId !== 'string') {
      return jsonResponse({ error: 'bookingId is required' }, 400);
    }
    if (!ALLOWED_TYPES.includes(type)) {
      return jsonResponse(
        { error: `type must be one of: ${ALLOWED_TYPES.join(', ')}` },
        400
      );
    }

    // Authorize caller: internal secret, admin/staff user, or matching booking sessionToken.
    const internalSecret = Deno.env.get('INTERNAL_EMAIL_SECRET') || '';
    const providedSecret = req.headers.get('x-email-secret') || '';
    let authorized = Boolean(internalSecret && constantTimeEquals(providedSecret, internalSecret));

    if (!authorized) {
      const userId = await getOptionalUserId(req);
      const admin = getAdminClient();

      if (userId) {
        const { data: profile } = await admin
          .from('profiles')
          .select('role')
          .eq('id', userId)
          .single();
        if (profile?.role === 'super_admin' || profile?.role === 'admin' || profile?.role === 'staff') {
          authorized = true;
        }
      }

      if (!authorized && sessionToken) {
        const { data: booking } = await admin
          .from('bookings')
          .select('session_token')
          .eq('id', bookingId)
          .maybeSingle();
        if (booking?.session_token && constantTimeEquals(String(booking.session_token), String(sessionToken))) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return jsonResponse({ error: 'Unauthorized email request' }, 403);
    }

    const result = await sendBookingEmail(bookingId, type, {
      reason: typeof reason === 'string' ? reason : undefined,
    });

    if (result.skipped) {
      return jsonResponse({ success: false, skipped: true, reason: result.reason }, 409);
    }
    if (!result.sent) {
      return jsonResponse({ success: false, error: result.reason || 'Failed to send email' }, 502);
    }

    return jsonResponse({ success: true, messageId: result.messageId }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
