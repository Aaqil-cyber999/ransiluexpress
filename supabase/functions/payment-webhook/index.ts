import { sendBookingEmail } from '../_shared/brevo.ts';
import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/cors.ts';

async function verifyHmacSha256(payload: string, signatureHex: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expectedHex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    diff |= expectedHex.charCodeAt(i) ^ signatureHex.charCodeAt(i);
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
    const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return jsonResponse({ error: 'Payment webhook secret is not configured' }, 503);
    }

    const rawBody = await req.text();
    const signature = req.headers.get('x-webhook-signature') || '';
    const isValid = await verifyHmacSha256(rawBody, signature.toLowerCase(), webhookSecret);
    if (!isValid) {
      return jsonResponse({ error: 'Invalid webhook signature' }, 401);
    }

    const payload = JSON.parse(rawBody);
    const {
      bookingId,
      provider,
      providerTxId,
      idempotencyKey,
      amountLkr,
      currency,
      status,
    } = payload;

    if (!bookingId || !provider || !providerTxId || !idempotencyKey || typeof amountLkr !== 'number' || !currency || !status) {
      return jsonResponse({ error: 'Missing required payment verification fields' }, 400);
    }

    const admin = getAdminClient();
    const { data, error } = await admin.rpc('verify_payment_webhook', {
      p_booking_id: bookingId,
      p_provider: String(provider),
      p_provider_tx_id: String(providerTxId),
      p_idempotency_key: String(idempotencyKey),
      p_amount_lkr: Math.round(amountLkr),
      p_currency: String(currency),
      p_payment_status: String(status),
      p_raw_payload: payload,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }

    // Only send confirmation & e-ticket email after payment is verified.
    let emailStatus: unknown = { skipped: true, reason: 'payment_not_verified' };
    if (String(status).toLowerCase() === 'verified') {
      try {
        emailStatus = await sendBookingEmail(String(bookingId), 'booking_confirmation');
      } catch (emailErr) {
        emailStatus = { sent: false, reason: emailErr instanceof Error ? emailErr.message : 'Email send failed' };
      }
    }

    return jsonResponse({ success: true, verification: data, email: emailStatus }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
