import QRCode from 'qrcode';

export interface QrMatrix {
  size: number;
  data: Uint8Array;
}

export function createQrMatrix(text: string): QrMatrix {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  return { size: qr.modules.size, data: qr.modules.data as Uint8Array };
}

export function ticketVerifyUrl(bookingRef: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/+$/, '/');
  return `${base}#/verify/${encodeURIComponent(bookingRef.trim().toUpperCase())}`;
}

export function parseTicketRef(payload: string): string | null {
  const text = (payload || '').trim();
  if (!text) return null;
  const marker = '#/verify/';
  const idx = text.toLowerCase().indexOf(marker);
  if (idx >= 0) {
    const rest = text.slice(idx + marker.length).split(/[?&#/]/)[0];
    const decoded = decodeURIComponent(rest).trim();
    return decoded || null;
  }
  const cleaned = text.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  return cleaned.length >= 4 ? cleaned : null;
}
