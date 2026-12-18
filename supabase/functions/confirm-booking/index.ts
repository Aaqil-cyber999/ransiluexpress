import { corsHeaders, getAdminClient, getOptionalUserId, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const {
      bookingId,
      sessionToken,
      customerName,
      customerPhone,
      customerEmail = '',
      passengers = [],
      paymentMode = 'pay_at_boarding',
    } = body ?? {};

    if (!bookingId || !sessionToken) {
      return jsonResponse({ error: 'bookingId and sessionToken are required' }, 400);
    }
    if (!customerName || String(customerName).trim().length < 2) {
      return jsonResponse({ error: 'Valid customer name is required' }, 400);
    }
    if (!customerPhone || String(customerPhone).trim().length < 7) {
      return jsonResponse({ error: 'Valid phone number is required' }, 400);
    }

    const userId = await getOptionalUserId(req);
    const admin = getAdminClient();

    const { data, error } = await admin.rpc('confirm_booking', {
      p_booking_id: bookingId,
      p_session_token: String(sessionToken).trim(),
      p_user_id: userId,
      p_customer_name: String(customerName).trim(),
      p_customer_phone: String(customerPhone).trim(),
      p_customer_email: String(customerEmail || '').trim(),
      p_passengers: passengers,
      p_payment_mode: paymentMode === 'online_pending' ? 'online_pending' : 'pay_at_boarding',
    });

    if (error) {
      const msg = error.message || 'Unable to confirm booking';
      if (msg.includes('HOLD_EXPIRED')) {
        return jsonResponse({
          error: 'Your temporary seat hold has expired. Please select your seats again.',
          code: 'HOLD_EXPIRED',
        }, 409);
      }
      if (error.code === '42501') {
        return jsonResponse({ error: 'Unauthorized booking access', code: 'UNAUTHORIZED' }, 403);
      }
      return jsonResponse({ error: msg, code: error.code || 'CONFIRM_FAILED' }, 400);
    }

    return jsonResponse({ success: true, booking: data }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
