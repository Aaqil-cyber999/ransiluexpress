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
      tripId,
      seatNumbers,
      sessionToken,
      passengers = [],
      boardingStop = '',
      droppingStop = '',
    } = body ?? {};

    if (!tripId || !Array.isArray(seatNumbers) || seatNumbers.length === 0) {
      return jsonResponse({ error: 'tripId and non-empty seatNumbers are required' }, 400);
    }
    if (!sessionToken || typeof sessionToken !== 'string' || sessionToken.trim().length < 8) {
      return jsonResponse({ error: 'Valid sessionToken is required' }, 400);
    }

    const userId = await getOptionalUserId(req);
    const admin = getAdminClient();

    const { data, error } = await admin.rpc('hold_seats', {
      p_trip_id: tripId,
      p_seat_numbers: seatNumbers.map(String),
      p_session_token: sessionToken.trim(),
      p_user_id: userId,
      p_passengers: passengers,
      p_boarding_stop: String(boardingStop || ''),
      p_dropping_stop: String(droppingStop || ''),
    });

    if (error) {
      const msg = error.message || 'Unable to hold seats';
      if (msg.startsWith('SEAT_UNAVAILABLE:')) {
        const conflictSeats = msg.replace('SEAT_UNAVAILABLE:', '').split(',').filter(Boolean);
        return jsonResponse({
          error: 'One or more selected seats were just reserved by another passenger.',
          code: 'SEAT_UNAVAILABLE',
          conflictSeats,
        }, 409);
      }
      return jsonResponse({ error: msg, code: error.code || 'HOLD_FAILED' }, 400);
    }

    return jsonResponse({ success: true, hold: data }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
