import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseAnonKey.includes('your-supabase')
);

export const supabase = createClient(
  supabaseUrl || 'https://hxksqjqopqjotttpsqrr.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

const SESSION_KEY = 'ransilu_booking_session_v1';

export function getBookingSessionToken(): string {
  try {
    let token = localStorage.getItem(SESSION_KEY);
    if (token && token.length >= 16) return token;

    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(SESSION_KEY, token);
    return token;
  } catch {
    return 'fallback-session-' + Math.random().toString(36).slice(2, 18);
  }
}

async function fallbackRpcCall<T>(
  functionName: string,
  body: Record<string, unknown>,
  userId: string | null
): Promise<{ data: T | null; error: string | null; code?: string; conflictSeats?: string[] }> {
  if (functionName === 'hold-seats') {
    const { data, error } = await supabase.rpc('hold_seats', {
      p_trip_id: body.tripId,
      p_seat_numbers: (body.seatNumbers as string[]) || [],
      p_session_token: String(body.sessionToken || '').trim(),
      p_user_id: userId,
      p_passengers: body.passengers || [],
      p_boarding_stop: String(body.boardingStop || ''),
      p_dropping_stop: String(body.droppingStop || ''),
    });

    if (error) {
      const msg = error.message || 'Unable to hold seats';
      if (msg.startsWith('SEAT_UNAVAILABLE:')) {
        const conflictSeats = msg.replace('SEAT_UNAVAILABLE:', '').split(',').filter(Boolean);
        return {
          data: null,
          error: 'One or more selected seats were just reserved by another passenger.',
          code: 'SEAT_UNAVAILABLE',
          conflictSeats,
        };
      }
      return { data: null, error: msg, code: error.code || 'HOLD_FAILED' };
    }
    return { data: { success: true, hold: data } as T, error: null };
  }

  if (functionName === 'confirm-booking') {
    const { data, error } = await supabase.rpc('confirm_booking', {
      p_booking_id: body.bookingId,
      p_session_token: String(body.sessionToken || '').trim(),
      p_user_id: userId,
      p_customer_name: String(body.customerName || '').trim(),
      p_customer_phone: String(body.customerPhone || '').trim(),
      p_customer_email: String(body.customerEmail || '').trim(),
      p_passengers: body.passengers || [],
      p_payment_mode: body.paymentMode === 'pay_at_boarding' ? 'pay_at_boarding' : 'online_pending',
    });

    if (error) {
      const msg = error.message || 'Unable to confirm booking';
      if (msg.includes('HOLD_EXPIRED')) {
        return {
          data: null,
          error: 'Your temporary seat hold has expired. Please select your seats again.',
          code: 'HOLD_EXPIRED',
        };
      }
      return { data: null, error: msg, code: error.code || 'CONFIRM_FAILED' };
    }
    return { data: { success: true, booking: data } as T, error: null };
  }

  if (functionName === 'cancel-booking') {
    let isAdmin = false;
    if (userId) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single();
      isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.role === 'staff';
    }
    const { data, error } = await supabase.rpc('cancel_booking', {
      p_booking_id: body.bookingId,
      p_actor_id: userId,
      p_session_token: body.sessionToken || null,
      p_is_admin: isAdmin,
      p_reason: String(body.reason || 'Cancelled by customer'),
    });
    if (error) return { data: null, error: error.message };
    return { data: { success: true, result: data } as T, error: null };
  }

  return { data: null, error: `Function ${functionName} is not available` };
}

export async function invokeEdgeFunction<T>(
  functionName: string,
  body: Record<string, unknown>
): Promise<{ data: T | null; error: string | null; code?: string; conflictSeats?: string[] }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  const userId = sessionData.session?.user?.id ?? null;

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey || '',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
    });

    // If Edge Function is not yet deployed (404), fall back to the atomic Postgres RPC
    if (res.status === 404) {
      return await fallbackRpcCall<T>(functionName, body, userId);
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = await res.json();
    } catch {
      // ignore non-json
    }

    if (!res.ok) {
      if (parsed.code === 'NOT_FOUND') {
        return await fallbackRpcCall<T>(functionName, body, userId);
      }
      return {
        data: null,
        error: (parsed.error as string) || `Request failed (${res.status})`,
        code: parsed.code as string | undefined,
        conflictSeats: parsed.conflictSeats as string[] | undefined,
      };
    }

    return { data: parsed as T, error: null };
  } catch {
    // Fallback cleanly to atomic Postgres RPC
    return await fallbackRpcCall<T>(functionName, body, userId);
  }
}
