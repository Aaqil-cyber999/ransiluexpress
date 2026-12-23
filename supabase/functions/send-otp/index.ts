import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/cors.ts';
import { normalizeLkPhone, sendSmsGo } from '../_shared/smsgo.ts';

const OTP_EXPIRY_SECONDS = 120;
const COOLDOWN_SECONDS = 30;
const MAX_PER_15_MIN = 5;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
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
    if (!normalizedPhone) {
      return jsonResponse({ error: 'Enter a valid mobile number (e.g. 077 123 4567).' }, 400);
    }

    const admin = getAdminClient();

    // Enforce cooldown & burst rate limit per phone number
    const now = Date.now();
    const fifteenMinAgo = new Date(now - 15 * 60 * 1000).toISOString();
    const { data: recent, error: recentErr } = await admin
      .from('phone_otps')
      .select('created_at')
      .eq('phone', normalizedPhone)
      .gte('created_at', fifteenMinAgo)
      .order('created_at', { ascending: false });

    if (recentErr) {
      return jsonResponse({ error: 'Unable to check OTP rate limit' }, 500);
    }

    if (recent && recent.length > 0) {
      const lastAgeSec = (now - new Date(recent[0].created_at).getTime()) / 1000;
      if (lastAgeSec < COOLDOWN_SECONDS) {
        return jsonResponse(
          { error: `Please wait ${Math.ceil(COOLDOWN_SECONDS - lastAgeSec)}s before requesting another OTP.` },
          429
        );
      }
      if (recent.length >= MAX_PER_15_MIN) {
        return jsonResponse({ error: 'Too many OTP requests. Please try again in 15 minutes.' }, 429);
      }
    }

    const code = generateSixDigitOtp();
    const pepper = Deno.env.get('OTP_PEPPER') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const codeHash = await sha256Hex(`${normalizedPhone}:${code}:${pepper}`);
    const expiresAt = new Date(now + OTP_EXPIRY_SECONDS * 1000).toISOString();

    const { error: insertErr } = await admin.from('phone_otps').insert({
      phone: normalizedPhone,
      code_hash: codeHash,
      expires_at: expiresAt,
    });

    if (insertErr) {
      return jsonResponse({ error: 'Unable to store OTP verification code' }, 500);
    }

    const message = `Your Ransilu Express verification code is ${code}. Valid for 2 minutes. Do not share this code.`;
    const smsRes = await sendSmsGo(normalizedPhone, message, 'ransilu-otp');

    if (smsRes.skipped) {
      return jsonResponse({ error: 'SMS gateway is not configured yet (missing SMSGO_API_KEY).' }, 503);
    }
    if (!smsRes.sent) {
      return jsonResponse({ error: smsRes.reason || 'Failed to send OTP SMS' }, 502);
    }

    return jsonResponse(
      { success: true, expiresInSeconds: OTP_EXPIRY_SECONDS },
      200
    );
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
