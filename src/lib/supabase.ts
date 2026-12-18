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

export async function invokeEdgeFunction<T>(
  functionName: string,
  body: Record<string, unknown>
): Promise<{ data: T | null; error: string | null; code?: string; conflictSeats?: string[] }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;

  const res = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey || '',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });

  let parsed: Record<string, unknown> = {};
  try {
    parsed = await res.json();
  } catch {
    // ignore non-json
  }

  if (!res.ok) {
    return {
      data: null,
      error: (parsed.error as string) || `Request failed (${res.status})`,
      code: parsed.code as string | undefined,
      conflictSeats: parsed.conflictSeats as string[] | undefined,
    };
  }

  return { data: parsed as T, error: null };
}
