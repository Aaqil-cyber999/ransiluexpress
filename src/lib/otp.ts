import { invokeEdgeFunction } from './supabase';

/**
 * Modular Phone OTP Verification Layer
 * --------------------------------------------------------------------------
 * - Default mode ('preview'): works immediately before an SMS gateway is
 *   connected. Generates a 6-digit OTP stored in sessionStorage with a
 *   2-minute expiry and returns `previewCode` so the flow can be tested
 *   end-to-end.
 * - Production mode (set `VITE_SMS_OTP_MODE=edge_function` in .env):
 *   calls your Supabase Edge Functions (`send-otp` & `verify-otp`) backed
 *   by your SMS provider (e.g. Notify.lk, Text.lk, Dialog SMS, Twilio).
 */

export const SMS_OTP_MODE: 'preview' | 'edge_function' =
  import.meta.env.VITE_SMS_OTP_MODE === 'edge_function' ? 'edge_function' : 'preview';

export const OTP_EXPIRY_SECONDS = 120;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;

const STORAGE_PREFIX = 'ransilu_phone_otp_';

interface StoredOtp {
  phone: string;
  code: string;
  expiresAt: number;
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11) return `0${digits.slice(2)}`;
  if (digits.length === 9 && digits.startsWith('7')) return `0${digits}`;
  return digits;
}

export function isValidPhone(raw: string): boolean {
  const digits = normalizePhone(raw);
  return digits.length >= 9 && digits.length <= 15;
}

export interface SendOtpResult {
  ok: boolean;
  error?: string;
  expiresInSeconds: number;
  isPreview: boolean;
  previewCode?: string;
}

export interface VerifyOtpResult {
  ok: boolean;
  error?: string;
}

export async function sendPhoneOtp(rawPhone: string): Promise<SendOtpResult> {
  const phone = normalizePhone(rawPhone);
  if (!isValidPhone(phone)) {
    return {
      ok: false,
      error: 'Enter a valid mobile number (e.g. 077 123 4567).',
      expiresInSeconds: 0,
      isPreview: SMS_OTP_MODE === 'preview',
    };
  }

  if (SMS_OTP_MODE === 'edge_function') {
    const res = await invokeEdgeFunction<{ success: boolean; expiresInSeconds?: number }>(
      'send-otp',
      { phone }
    );
    if (res.error || !res.data?.success) {
      return {
        ok: false,
        error: res.error || 'Could not send OTP SMS. Please try again.',
        expiresInSeconds: 0,
        isPreview: false,
      };
    }
    return {
      ok: true,
      expiresInSeconds: res.data.expiresInSeconds || OTP_EXPIRY_SECONDS,
      isPreview: false,
    };
  }

  // Preview mode (until real SMS gateway is purchased & configured)
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const record: StoredOtp = {
    phone,
    code,
    expiresAt: Date.now() + OTP_EXPIRY_SECONDS * 1000,
  };
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${phone}`, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }

  return {
    ok: true,
    expiresInSeconds: OTP_EXPIRY_SECONDS,
    isPreview: true,
    previewCode: code,
  };
}

export async function verifyPhoneOtp(rawPhone: string, rawCode: string): Promise<VerifyOtpResult> {
  const phone = normalizePhone(rawPhone);
  const code = rawCode.replace(/\D/g, '');

  if (code.length !== 6) {
    return { ok: false, error: 'Please enter the 6-digit OTP code.' };
  }

  if (SMS_OTP_MODE === 'edge_function') {
    const res = await invokeEdgeFunction<{ verified: boolean }>('verify-otp', {
      phone,
      code,
    });
    if (res.error || !res.data?.verified) {
      return { ok: false, error: res.error || 'Invalid or expired OTP code.' };
    }
    return { ok: true };
  }

  // Preview mode verification
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${phone}`);
    if (!raw) {
      return { ok: false, error: 'Please request a new OTP code first.' };
    }
    const record = JSON.parse(raw) as StoredOtp;
    if (Date.now() > record.expiresAt) {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${phone}`);
      return { ok: false, error: 'OTP expired. Please resend a new code.' };
    }
    if (record.code !== code) {
      return { ok: false, error: 'Incorrect OTP code. Please try again.' };
    }
    sessionStorage.removeItem(`${STORAGE_PREFIX}${phone}`);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not verify OTP. Please try again.' };
  }
}
