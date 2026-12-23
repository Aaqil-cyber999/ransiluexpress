export interface SmsSendResult {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
  data?: unknown;
}

const SMSGO_API_URL = 'https://api.smsgo.lk/api/v1/sms/send';
const DEFAULT_SANDBOX_MASK = 'SMSGoTest';

/**
 * Normalizes Sri Lankan mobile numbers to SMSGo format: 947XXXXXXXX (no '+').
 */
export function normalizeLkPhone(raw: string): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11 && digits[2] === '7') return digits;
  if (digits.startsWith('0') && digits.length === 10 && digits[1] === '7') return `94${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith('7')) return `94${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return null;
}

/**
 * Sends a single SMS via SMSGo.lk REST API.
 * Uses server-only secrets:
 * - SMSGO_API_KEY (sg_live_... for production, sg_test_... for sandbox)
 * - SMSGO_SENDER_MASK (your approved mask, defaults to 'SMSGoTest' for sandbox)
 */
export async function sendSmsGo(
  rawPhone: string,
  message: string,
  campaignName?: string
): Promise<SmsSendResult> {
  const apiKey = Deno.env.get('SMSGO_API_KEY');
  if (!apiKey) {
    return { sent: false, skipped: true, reason: 'SMSGO_API_KEY not configured' };
  }

  const to = normalizeLkPhone(rawPhone);
  if (!to) {
    return { sent: false, reason: 'Invalid phone number format' };
  }

  const mask = (Deno.env.get('SMSGO_SENDER_MASK') || DEFAULT_SANDBOX_MASK).trim();

  const response = await fetch(SMSGO_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({
      to,
      message,
      mask,
      ...(campaignName ? { campaignName } : {}),
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const errMsg =
      (data && (data.message || data.error)) || `SMSGo API error (${response.status})`;
    return { sent: false, reason: String(errMsg).slice(0, 200), data };
  }

  return { sent: true, data };
}
