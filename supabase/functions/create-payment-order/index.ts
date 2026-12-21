import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/cors.ts';

/**
 * Create Payment Order (Gateway-Ready Edge Function)
 * --------------------------------------------------------------------------
 * - Validates booking ownership via sessionToken
 * - Uses atomic server-side RPC `create_payment_order` (never trusts client amount)
 * - Prevents duplicate charges (idempotencyKey + reused active session)
 * - Plug in your gateway SDK/API call (PayHere / WebXPay / Stripe) where marked below
 *   using Deno.env.get('PAYMENT_GATEWAY_API_KEY') — never expose secrets to frontend.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const { bookingId, sessionToken, provider, idempotencyKey } = body || {};

    if (!bookingId || !sessionToken) {
      return jsonResponse({ error: 'bookingId and sessionToken are required' }, 400);
    }

    const admin = getAdminClient();
    const { data, error } = await admin.rpc('create_payment_order', {
      p_booking_id: bookingId,
      p_session_token: String(sessionToken),
      p_provider: provider ? String(provider) : 'card_gateway',
      p_idempotency_key: idempotencyKey ? String(idempotencyKey) : null,
    });

    if (error) {
      const code = error.message || 'PAYMENT_ORDER_ERROR';
      const status =
        code === 'UNAUTHORIZED_BOOKING_ACCESS' ? 403 : code === 'ALREADY_PAID' ? 409 : 400;
      return jsonResponse({ error: code, code }, status);
    }

    // ------------------------------------------------------------------
    // PLUG IN PAYMENT GATEWAY SESSION CREATION HERE WHEN READY:
    //   const apiKey = Deno.env.get('PAYMENT_GATEWAY_API_KEY');
    //   Call PayHere / WebXPay / Stripe server API with:
    //     order_id: data.order_ref
    //     amount: data.amount_lkr
    //     currency: data.currency ('LKR')
    //   Return { checkoutUrl, paymentToken } to redirect customer safely.
    // ------------------------------------------------------------------
    const gatewayConfigured = Boolean(Deno.env.get('PAYMENT_GATEWAY_API_KEY'));

    return jsonResponse(
      {
        success: true,
        order: data,
        gatewayConfigured,
        checkoutUrl: null,
        message: gatewayConfigured
          ? 'Payment order created.'
          : 'Payment order saved. Connect PAYMENT_GATEWAY_API_KEY to redirect to live checkout.',
      },
      200
    );
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
