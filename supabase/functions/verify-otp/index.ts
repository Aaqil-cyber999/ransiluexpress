import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/cors.ts';
import { normalizeLkPhone } from '../_shared/smsgo.ts';

const MAX_ATTEMPTS = 5;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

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
    const normalizedPhone = normalizeLkPhone(body?.phone);
    const code = String(body?.code || '').replace(/\D/g, '');

    if (!normalizedPhone) {
      return jsonResponse({ verified: false, error: 'Invalid phone number.' }, 400);
    }
    if (code.length !== 6) {
      return jsonResponse({ verified: false, error: 'Please enter the 6-digit OTP code.' }, 400);
    }

    const admin = getAdminClient();
    const { data: record, error } = await admin
      .from('phone_otps')
      .select('id, code_hash, attempts, expires_at, consumed_at')
      .eq('phone', normalizedPhone)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !record) {
      return jsonResponse({ verified: false, error: 'Please request a new OTP code first.' }, 400);
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      return jsonResponse({ verified: false, error: 'OTP expired. Please resend a new code.' }, 400);
    }

    if (record.attempts >= MAX_ATTEMPTS) {
      return jsonResponse({ verified: false, error: 'Too many failed attempts. Please request a new OTP.' }, 429);
    }

    const pepper = Deno.env.get('OTP_PEPPER') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const expectedHash = await sha256Hex(`${normalizedPhone}:${code}:${pepper}`);

    if (!constantTimeEquals(expectedHash, record.code_hash)) {
      await admin
        .from('phone_otps')
        .update({ attempts: record.attempts + 1 })
        .eq('id', record.id);
      return jsonResponse({ verified: false, error: 'Incorrect OTP code. Please try again.' }, 400);
    }

    await admin
      .from('phone_otps')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', record.id);

    return jsonResponse({ verified: true }, 200);
  } catch (err) {
    return jsonResponse({ verified: false, error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
