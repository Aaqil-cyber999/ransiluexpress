import { corsHeaders, getAdminClient, getOptionalUserId, jsonResponse } from '../_shared/cors.ts';
import { sendSmsGo } from '../_shared/smsgo.ts';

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
    const { phone, message, campaignName } = body ?? {};

    if (!phone || typeof phone !== 'string') {
      return jsonResponse({ error: 'phone is required' }, 400);
    }
    if (!message || typeof message !== 'string' || message.trim().length < 2 || message.length > 640) {
      return jsonResponse({ error: 'Valid message (2-640 chars) is required' }, 400);
    }

    // Authorize: internal secret OR admin/staff user (never an open relay).
    const internalSecret = Deno.env.get('INTERNAL_SMS_SECRET') || Deno.env.get('INTERNAL_EMAIL_SECRET') || '';
    const providedSecret = req.headers.get('x-sms-secret') || '';
    let authorized = Boolean(internalSecret && constantTimeEquals(providedSecret, internalSecret));

    if (!authorized) {
      const userId = await getOptionalUserId(req);
      if (userId) {
        const admin = getAdminClient();
        const { data: profile } = await admin
          .from('profiles')
          .select('role')
          .eq('id', userId)
          .single();
        authorized =
          profile?.role === 'super_admin' ||
          profile?.role === 'admin' ||
          profile?.role === 'staff';
      }
    }

    if (!authorized) {
      return jsonResponse({ error: 'Unauthorized SMS request' }, 403);
    }

    const result = await sendSmsGo(
      phone,
      message.trim(),
      typeof campaignName === 'string' ? campaignName : 'ransilu-transactional'
    );

    if (result.skipped) {
      return jsonResponse({ success: false, skipped: true, reason: result.reason }, 503);
    }
    if (!result.sent) {
      return jsonResponse({ success: false, error: result.reason || 'Failed to send SMS' }, 502);
    }

    return jsonResponse({ success: true, data: result.data }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
