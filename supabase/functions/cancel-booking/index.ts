import { sendBookingEmail } from '../_shared/brevo.ts';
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
    const { bookingId, sessionToken = null, reason = 'Cancelled by customer' } = body ?? {};
    if (!bookingId) {
      return jsonResponse({ error: 'bookingId is required' }, 400);
    }

    const userId = await getOptionalUserId(req);
    const admin = getAdminClient();

    let isAdmin = false;
    if (userId) {
      const { data: profile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single();
      isAdmin = profile?.role === 'admin' || profile?.role === 'staff';
    }

    const { data, error } = await admin.rpc('cancel_booking', {
      p_booking_id: bookingId,
      p_actor_id: userId,
      p_session_token: sessionToken,
      p_is_admin: isAdmin,
      p_reason: String(reason || 'Cancelled'),
    });

    if (error) {
      if (error.code === '42501') {
        return jsonResponse({ error: 'Unauthorized cancellation' }, 403);
      }
      return jsonResponse({ error: error.message }, 400);
    }

    let emailStatus: unknown = { skipped: true };
    try {
      emailStatus = await sendBookingEmail(String(bookingId), 'booking_cancellation', {
        reason: String(reason || 'Cancelled'),
      });
    } catch (emailErr) {
      emailStatus = { sent: false, reason: emailErr instanceof Error ? emailErr.message : 'Email send failed' };
    }

    return jsonResponse({ success: true, result: data, email: emailStatus }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
