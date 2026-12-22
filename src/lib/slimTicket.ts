import type { Gender } from '../types/booking';
import { formatColomboDate, formatColomboTime, formatLkr } from './format';
import { createQrMatrix, ticketVerifyUrl } from './qr';

export interface SlimTicketData {
  booking_ref: string;
  status: string;
  customer_name: string;
  customer_phone?: string | null;
  boarding_stop?: string | null;
  dropping_stop?: string | null;
  subtotal_lkr?: number | null;
  service_fee_lkr?: number | null;
  total_amount_lkr: number;
  trip: {
    departure_time: string;
    origin: string;
    destination: string;
    estimated_duration_mins?: number | null;
    bus_name?: string | null;
    bus_type?: string | null;
    registration_number?: string | null;
  };
  seats: Array<{
    seat_number: string;
    passenger_name: string | null;
    passenger_gender: Gender | null;
    price_lkr: number;
    status?: string | null;
  }>;
}

const FONT_SANS = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const FONT_MONO = 'Consolas, "Courier New", monospace';

const PAGE_BG = '#EEF4FB';
const INK = '#0F172A';
const GOLD = '#FDE68A';
const SKY_SOFT = 'rgba(186, 230, 253, 0.78)';

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function dashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color = '#CBD5E1',
  dash: number[] = [4, 4],
  width = 1
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBusIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, s = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  roundRectPath(ctx, -7.5, -5.5, 15, 11, 2.6);
  ctx.stroke();
  ctx.fillRect(-5.4, -3, 4, 3.1);
  ctx.fillRect(1.4, -3, 4, 3.1);
  ctx.beginPath();
  ctx.arc(-4.2, 6.2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4.2, 6.2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCalendarIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  roundRectPath(ctx, cx - 4.5, cy - 3.6, 9, 8.4, 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 4.5, cy - 0.5);
  ctx.lineTo(cx + 4.5, cy - 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 2.2, cy - 5.3);
  ctx.lineTo(cx - 2.2, cy - 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 2.2, cy - 5.3);
  ctx.lineTo(cx + 2.2, cy - 3);
  ctx.stroke();
  ctx.restore();
}

function drawClockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy - 0.4, 4.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 2.9);
  ctx.lineTo(cx, cy - 0.4);
  ctx.lineTo(cx + 1.9, cy + 0.7);
  ctx.stroke();
  ctx.restore();
}

function drawTicketIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.35;
  ctx.lineJoin = 'round';
  roundRectPath(ctx, cx - 7, cy - 5, 14, 10, 2.2);
  ctx.stroke();
  ctx.setLineDash([1.8, 1.8]);
  ctx.beginPath();
  ctx.moveTo(cx + 0.5, cy - 4);
  ctx.lineTo(cx + 0.5, cy + 4);
  ctx.stroke();
  ctx.restore();
}

function drawShieldIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6.5);
  ctx.lineTo(cx + 5.6, cy - 4.2);
  ctx.lineTo(cx + 5.6, cy + 0.8);
  ctx.quadraticCurveTo(cx + 5.6, cy + 4.8, cx, cy + 6.8);
  ctx.quadraticCurveTo(cx - 5.6, cy + 4.8, cx - 5.6, cy + 0.8);
  ctx.lineTo(cx - 5.6, cy - 4.2);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 2.4, cy + 0.3);
  ctx.lineTo(cx - 0.5, cy + 2.2);
  ctx.lineTo(cx + 2.8, cy - 1.5);
  ctx.stroke();
  ctx.restore();
}

interface StatusInfo {
  label: string;
  kind: 'ok' | 'void' | 'wait';
  bg: string;
  border: string;
  color: string;
  message: string;
  noteBg: string;
  noteBorder: string;
  noteTitle: string;
  noteText: string;
  noteIconBg: string;
  noteIcon: string;
}

function statusInfo(status: string): StatusInfo {
  if (status === 'confirmed') {
    return {
      label: 'Confirmed',
      kind: 'ok',
      bg: 'rgba(52, 211, 153, 0.15)',
      border: 'rgba(52, 211, 153, 0.35)',
      color: '#6EE7B7',
      message: '',
      noteBg: '#FEF2F2',
      noteBorder: 'rgba(248, 113, 113, 0.5)',
      noteTitle: '#991B1B',
      noteText: '#7F1D1D',
      noteIconBg: '#FEE2E2',
      noteIcon: '#DC2626',
    };
  }
  if (status === 'cancelled' || status === 'expired' || status === 'failed') {
    const label = status === 'cancelled' ? 'Cancelled' : status === 'expired' ? 'Expired' : 'Failed';
    const message =
      status === 'cancelled'
        ? 'This booking has been cancelled and is not valid for boarding.'
        : 'This booking expired and is not valid for boarding.';
    return {
      label,
      kind: 'void',
      bg: 'rgba(248, 113, 113, 0.15)',
      border: 'rgba(248, 113, 113, 0.35)',
      color: '#FCA5A5',
      message,
      noteBg: '#FEF2F2',
      noteBorder: 'rgba(248, 113, 113, 0.5)',
      noteTitle: '#991B1B',
      noteText: '#7F1D1D',
      noteIconBg: '#FEE2E2',
      noteIcon: '#DC2626',
    };
  }
  const raw = status.replace(/_/g, ' ');
  const label = raw.charAt(0).toUpperCase() + raw.slice(1);
  const message =
    status === 'payment_verifying'
      ? 'Payment verification is in progress. Do not board until this booking is confirmed.'
      : 'Payment is still pending. Do not board until this booking is confirmed.';
  return {
    label,
    kind: 'wait',
    bg: 'rgba(251, 191, 36, 0.15)',
    border: 'rgba(251, 191, 36, 0.35)',
    color: GOLD,
    message,
    noteBg: '#FFFBEB',
    noteBorder: 'rgba(251, 191, 36, 0.55)',
    noteTitle: '#92400E',
    noteText: '#78350F',
    noteIconBg: '#FDE68A',
    noteIcon: '#92400E',
  };
}

export function buildSlimTicketCanvas(
  booking: SlimTicketData,
  logoImg?: HTMLImageElement | null
): HTMLCanvasElement {
  const scale = 1; // Exact preview size (4.65in at 96 DPI)
  const cardW = 446; // 4.65in at 96 DPI (matches preview & print width)
  const M = 8;
  const W = cardW + M * 2;
  const cardX = M;
  const padX = cardX + 20;
  const innerRight = cardX + cardW - 20;
  const innerW = innerRight - padX;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser');

  const info = statusInfo(booking.status);
  const routeCode = (name: string) => name.trim().slice(0, 3).toUpperCase();

  const stops = [
    booking.boarding_stop
      ? { label: 'Boarding Point', value: booking.boarding_stop, color: '#059669' }
      : null,
    booking.dropping_stop
      ? { label: 'Dropping Point', value: booking.dropping_stop, color: '#E11D48' }
      : null,
  ].filter((r): r is { label: string; value: string; color: string } => Boolean(r));

  const seats = booking.seats;
  const seatCount = seats.length;
  const coachLine = [booking.trip.bus_name, booking.trip.registration_number].filter(Boolean).join(' · ');

  // ── Layout pass ────────────────────────────────────────────────────────────
  const cardTop = M;
  const stubH = 180;
  const perfY = cardTop + stubH + 7;
  const bodyTop = cardTop + stubH + 14;

  let cur = bodyTop + 16;

  // Title row
  const titleRowTop = cur;
  cur += 30 + 12;

  // Boarding / dropping tiles
  const stopsTop = cur;
  const stopTileH = 46;
  if (stops.length > 0) cur += stopTileH + 12;

  // Seat rows
  const seatsTop = cur;
  const seatRowH = 46;
  const seatGap = 8;
  if (seatCount > 0) cur += seatCount * seatRowH + (seatCount - 1) * seatGap + 12;

  // Fare summary
  const fareTop = cur;
  const fareH = 86;
  cur += fareH + 12;

  // Bottom card: QR boarding verification (confirmed) or status notice
  const verifyTileW = 136;
  const verifyTileH = 140;
  ctx.font = `500 8px ${FONT_SANS}`;
  const verifyTextX = padX + 12 + 34 + 10;
  const verifyTileX = innerRight - 12 - verifyTileW;
  const verifyTextMaxW = verifyTileX - 12 - verifyTextX;
  const verifyCopy = `Present this QR code or booking reference ${booking.booking_ref} with a valid NIC / Passport to the conductor 15 minutes before departure.`;
  const verifyLines = info.kind === 'ok' ? wrapText(ctx, verifyCopy, verifyTextMaxW) : [];
  const verifyLinesH = 11 + 4 + verifyLines.length * 10.5;
  const verifyContentH = info.kind === 'ok' ? Math.max(verifyTileH, verifyLinesH, 34) : 34;
  const verifyCardH = verifyContentH + 24;
  const verifyTop = cur;
  cur += verifyCardH;

  const rulesTop = cur + 10;
  const rulesH = 34;
  cur = rulesTop + rulesH;

  const cardBottom = cur + 14;

  const footerY = cardBottom + 16;
  const H = footerY + 10;

  // ── Render pass ────────────────────────────────────────────────────────────
  canvas.width = W * scale;
  canvas.height = H * scale;
  ctx.scale(scale, scale);
  ctx.textBaseline = 'alphabetic';

  // Page backdrop
  ctx.fillStyle = PAGE_BG;
  ctx.fillRect(0, 0, W, H);

  // Card with soft shadow
  ctx.save();
  ctx.shadowColor = 'rgba(44, 62, 80, 0.20)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  roundRectPath(ctx, cardX, cardTop, cardW, cardBottom - cardTop, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Midnight sapphire stub (clipped to card)
  ctx.save();
  roundRectPath(ctx, cardX, cardTop, cardW, cardBottom - cardTop, 20);
  ctx.clip();
  const stubGrad = ctx.createLinearGradient(cardX, cardTop, cardX + cardW, cardTop + stubH);
  stubGrad.addColorStop(0, '#0F172A');
  stubGrad.addColorStop(0.55, '#1E3A5F');
  stubGrad.addColorStop(1, '#0F2942');
  ctx.fillStyle = stubGrad;
  ctx.fillRect(cardX, cardTop, cardW, stubH);

  const skyGlow = ctx.createRadialGradient(cardX + cardW - 24, cardTop + 12, 0, cardX + cardW - 24, cardTop + 12, 130);
  skyGlow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  skyGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = skyGlow;
  ctx.fillRect(cardX, cardTop, cardW, stubH);

  const goldGlow = ctx.createRadialGradient(padX, cardTop + stubH - 6, 0, padX, cardTop + stubH - 6, 120);
  goldGlow.addColorStop(0, 'rgba(253, 230, 138, 0.12)');
  goldGlow.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(cardX, cardTop, cardW, stubH);
  ctx.restore();

  // ── Stub header: brand logo + status pill ───────────────────────────────────
  const headerTop = cardTop + 16;
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const logoH = 22;
    const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
    const logoW = Math.min(92, Math.round(logoH * ratio));
    const boxW = logoW + 16;
    const boxH = 32;
    roundRectPath(ctx, padX, headerTop, boxW, boxH, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.drawImage(logoImg, padX + 8, headerTop + (boxH - logoH) / 2, logoW, logoH);

    ctx.textAlign = 'left';
    ctx.fillStyle = SKY_SOFT;
    ctx.font = `700 7.2px ${FONT_SANS}`;
    ctx.fillText('E-TICKET · DIGITAL PASS', padX + boxW + 10, headerTop + 19);
  } else {
    roundRectPath(ctx, padX, headerTop, 32, 32, 10);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawBusIcon(ctx, padX + 16, headerTop + 15.5, GOLD, 0.95);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 10.5px ${FONT_SANS}`;
    ctx.fillText('RANSILU EXPRESS', padX + 40, headerTop + 14);
    ctx.fillStyle = SKY_SOFT;
    ctx.font = `700 7px ${FONT_SANS}`;
    ctx.fillText('E-TICKET · DIGITAL PASS', padX + 40, headerTop + 26);
  }

  ctx.font = `700 8px ${FONT_SANS}`;
  const pillTextW = ctx.measureText(info.label).width;
  const pillW = pillTextW + 28;
  const pillH = 22;
  const pillX = innerRight - pillW;
  const pillY = headerTop + 5;
  roundRectPath(ctx, pillX, pillY, pillW, pillH, 11);
  ctx.fillStyle = info.bg;
  ctx.fill();
  ctx.strokeStyle = info.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (info.kind === 'ok') {
    dot(ctx, pillX + 11, pillY + pillH / 2, 2.4, info.color);
  } else {
    dot(ctx, pillX + 11, pillY + pillH / 2, 2.4, info.color);
  }
  ctx.fillStyle = info.color;
  ctx.textAlign = 'left';
  ctx.fillText(info.label, pillX + 17, pillY + 14.2);

  // ── Route row ───────────────────────────────────────────────────────────────
  const routeTop = headerTop + 32 + 18;
  const codeBaseline = routeTop + 26;
  ctx.font = `800 28px ${FONT_SANS}`;
  const originCode = routeCode(booking.trip.origin);
  const destCode = routeCode(booking.trip.destination);
  const originW = ctx.measureText(originCode).width;
  const destW = ctx.measureText(destCode).width;

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.fillText(originCode, padX, codeBaseline);
  ctx.textAlign = 'right';
  ctx.fillText(destCode, innerRight, codeBaseline);

  ctx.font = `600 8.6px ${FONT_SANS}`;
  ctx.fillStyle = SKY_SOFT;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, booking.trip.origin, cardW / 2 - 44), padX, codeBaseline + 15);
  ctx.textAlign = 'right';
  ctx.fillText(fitText(ctx, booking.trip.destination, cardW / 2 - 44), innerRight, codeBaseline + 15);

  const lineY = routeTop + 17;
  const lineLeft = padX + originW + 12;
  const lineRight = innerRight - destW - 12;
  if (lineRight > lineLeft + 70) {
    dot(ctx, lineLeft, lineY, 2.3, GOLD);
    dot(ctx, lineRight, lineY, 2.3, GOLD);
    let pillLeft = (lineLeft + lineRight) / 2;
    let pillRight = pillLeft;
    if (booking.trip.estimated_duration_mins) {
      const mins = booking.trip.estimated_duration_mins;
      const dur = `${Math.floor(mins / 60)}h ${mins % 60}m`;
      ctx.font = `700 7.4px ${FONT_SANS}`;
      const durW = ctx.measureText(dur).width + 16;
      pillLeft = (lineLeft + lineRight) / 2 - durW / 2;
      pillRight = pillLeft + durW;
      roundRectPath(ctx, pillLeft, lineY - 8, durW, 16, 8);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.textAlign = 'center';
      ctx.fillText(dur, pillLeft + durW / 2, lineY + 2.6);
    }
    dashedLine(ctx, lineLeft + 6, pillLeft - 6, lineY, 'rgba(255, 255, 255, 0.30)', [2, 4], 1);
    dashedLine(ctx, pillRight + 6, lineRight - 6, lineY, 'rgba(255, 255, 255, 0.30)', [2, 4], 1);
  }

  // ── Info grid: date / departs / coach ───────────────────────────────────────
  const gridTop = routeTop + 56;
  const gridH = 42;
  roundRectPath(ctx, padX, gridTop, innerW, gridH, 13);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const infoCols = [
    { x: padX, w: Math.round(innerW * 0.31), label: 'Date', icon: 'calendar' as const },
    {
      x: padX + Math.round(innerW * 0.31),
      w: Math.round(innerW * 0.24),
      label: 'Departs',
      icon: 'clock' as const,
    },
    {
      x: padX + Math.round(innerW * 0.55),
      w: innerW - Math.round(innerW * 0.55),
      label: 'Coach',
      icon: 'bus' as const,
    },
  ];
  const infoValues = [
    formatColomboDate(booking.trip.departure_time),
    formatColomboTime(booking.trip.departure_time),
    coachLine || '—',
  ];
  for (let i = 0; i < infoCols.length; i++) {
    const col = infoCols[i];
    const iconX = col.x + 13;
    const iconY = gridTop + 15;
    if (col.icon === 'calendar') drawCalendarIcon(ctx, iconX, iconY, GOLD);
    else if (col.icon === 'clock') drawClockIcon(ctx, iconX, iconY, GOLD);
    else drawBusIcon(ctx, iconX, iconY, GOLD, 0.72);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.70)';
    ctx.font = `700 6px ${FONT_SANS}`;
    ctx.fillText(col.label.toUpperCase(), col.x + 25, gridTop + 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 8.3px ${FONT_SANS}`;
    ctx.fillText(fitText(ctx, infoValues[i], col.w - 31), col.x + 25, gridTop + 30);
  }

  // ── Perforated divider + cutouts ────────────────────────────────────────────
  dashedLine(ctx, padX, innerRight, perfY, 'rgba(148, 163, 184, 0.55)', [5, 4], 1.5);
  for (const cx of [cardX, cardX + cardW]) {
    ctx.beginPath();
    ctx.arc(cx, perfY, 12, 0, Math.PI * 2);
    ctx.fillStyle = PAGE_BG;
    ctx.fill();
  }

  // ── Body: title row ─────────────────────────────────────────────────────────
  roundRectPath(ctx, padX, titleRowTop, 30, 30, 10);
  ctx.fillStyle = INK;
  ctx.fill();
  drawTicketIcon(ctx, padX + 15, titleRowTop + 15, GOLD);

  // Right pills
  const refText = booking.booking_ref;
  ctx.font = `800 8.5px ${FONT_MONO}`;
  const refW = ctx.measureText(refText).width + 18;
  const pillTop = titleRowTop + 5;
  const refX = innerRight - refW;
  roundRectPath(ctx, refX, pillTop, refW, 20, 10);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.font = `800 8.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(refText, refX + refW / 2, pillTop + 13.3);

  let titleRightEdge = refX - 10;
  if (seatCount > 1) {
    const countText = `${seatCount} seats`;
    ctx.font = `700 7.6px ${FONT_SANS}`;
    const countW = ctx.measureText(countText).width + 16;
    const countX = refX - 6 - countW;
    roundRectPath(ctx, countX, pillTop, countW, 20, 10);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = `700 7.6px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(countText, countX + countW / 2, pillTop + 13.1);
    titleRightEdge = countX - 10;
  }

  const titleMaxW = titleRightEdge - (padX + 40);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `800 11px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, 'Passenger & Seat Details', titleMaxW), padX + 40, titleRowTop + 13);
  ctx.fillStyle = '#64748B';
  ctx.font = `500 7.6px ${FONT_SANS}`;
  const subtitle = `${formatColomboTime(booking.trip.departure_time)}${booking.trip.bus_type ? ` · ${booking.trip.bus_type}` : ''}`;
  ctx.fillText(fitText(ctx, subtitle, titleMaxW), padX + 40, titleRowTop + 26);

  // ── Boarding / dropping tiles ───────────────────────────────────────────────
  if (stops.length > 0) {
    const tileW = stops.length === 1 ? innerW : (innerW - 8) / 2;
    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      const x = padX + i * (tileW + 8);
      roundRectPath(ctx, x, stopsTop, tileW, stopTileH, 13);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.stroke();
      dot(ctx, x + 12, stopsTop + 15.5, 2.2, stop.color);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748B';
      ctx.font = `700 6.6px ${FONT_SANS}`;
      ctx.fillText(stop.label.toUpperCase(), x + 18, stopsTop + 18);
      ctx.fillStyle = INK;
      ctx.font = `700 9.6px ${FONT_SANS}`;
      ctx.fillText(fitText(ctx, stop.value, tileW - 24), x + 12, stopsTop + 34);
    }
  }

  // ── Passenger & seat rows ───────────────────────────────────────────────────
  for (let i = 0; i < seats.length; i++) {
    const seat = seats[i];
    const isFemale = seat.passenger_gender === 'female';
    const y = seatsTop + i * (seatRowH + seatGap);
    roundRectPath(ctx, padX, y, innerW, seatRowH, 14);
    ctx.fillStyle = isFemale ? 'rgba(252, 231, 243, 0.75)' : 'rgba(219, 234, 254, 0.75)';
    ctx.fill();
    ctx.strokeStyle = isFemale ? 'rgba(219, 39, 119, 0.45)' : 'rgba(37, 99, 235, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    roundRectPath(ctx, padX + 12, y + 6, 44, 34, 9);
    ctx.fillStyle = isFemale ? '#DB2777' : '#2563EB';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = `700 6.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('SEAT', padX + 12 + 22, y + 17);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 12px ${FONT_SANS}`;
    ctx.fillText(`${seat.seat_number}`, padX + 12 + 22, y + 32);

    const priceText = formatLkr(seat.price_lkr);
    ctx.font = `800 10px ${FONT_SANS}`;
    const priceW = ctx.measureText(priceText).width;
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.fillText(priceText, innerRight - 12, y + 19);

    const nameX = padX + 62;
    const nameMax = innerRight - 12 - priceW - 12 - nameX;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `700 10px ${FONT_SANS}`;
    ctx.fillText(
      fitText(ctx, seat.passenger_name || booking.customer_name || 'Passenger', nameMax),
      nameX,
      y + 19
    );
    ctx.fillStyle = isFemale ? '#9D174D' : '#1E40AF';
    ctx.font = `700 7.6px ${FONT_SANS}`;
    ctx.fillText(isFemale ? 'Female Passenger ♀' : 'Male Passenger ♂', nameX, y + 32);

    if (seat.status) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748B';
      ctx.font = `600 6.8px ${FONT_SANS}`;
      ctx.fillText(seat.status, innerRight - 12, y + 32);
    }
  }

  // ── Fare summary ────────────────────────────────────────────────────────────
  roundRectPath(ctx, padX, fareTop, innerW, fareH, 16);
  ctx.fillStyle = INK;
  ctx.fill();

  const seatPrices = seats.map((s) => s.price_lkr);
  const uniformPrice = seatPrices.length > 0 && seatPrices.every((p) => p === seatPrices[0]);
  const computedBase = seatPrices.reduce((sum, p) => sum + p, 0);
  const baseFare = booking.subtotal_lkr ?? computedBase;
  const serviceFee = booking.service_fee_lkr ?? Math.max(0, booking.total_amount_lkr - baseFare);
  const baseLabel = uniformPrice
    ? `Base Fare (${seatCount} × ${formatLkr(seatPrices[0])})`
    : `Base Fare (${seatCount} ${seatCount === 1 ? 'seat' : 'seats'})`;

  ctx.font = `500 7.6px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(fitText(ctx, baseLabel, innerW - 110), padX + 16, fareTop + 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ECF0F1';
  ctx.font = `600 7.6px ${FONT_SANS}`;
  ctx.fillText(formatLkr(baseFare), innerRight - 16, fareTop + 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 7.6px ${FONT_SANS}`;
  ctx.fillText('Bank & Service Fee', padX + 16, fareTop + 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ECF0F1';
  ctx.font = `600 7.6px ${FONT_SANS}`;
  ctx.fillText(formatLkr(serviceFee), innerRight - 16, fareTop + 40);

  dashedLine(ctx, padX + 16, innerRight - 16, fareTop + 52, 'rgba(255, 255, 255, 0.22)', [3, 3], 1);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 9px ${FONT_SANS}`;
  ctx.fillText('Total Payable', padX + 16, fareTop + 72);
  ctx.textAlign = 'right';
  ctx.fillStyle = GOLD;
  ctx.font = `800 15px ${FONT_SANS}`;
  ctx.fillText(formatLkr(booking.total_amount_lkr), innerRight - 16, fareTop + 73);

  // ── Bottom card: QR boarding verification (confirmed) or status notice ──────
  if (info.kind === 'ok') {
    const hGrad = ctx.createLinearGradient(padX, verifyTop, innerRight, verifyTop + verifyCardH);
    hGrad.addColorStop(0, '#F8FAFC');
    hGrad.addColorStop(1, '#EEF4FB');
    roundRectPath(ctx, padX, verifyTop, innerW, verifyCardH, 16);
    ctx.fillStyle = hGrad;
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.stroke();

    roundRectPath(ctx, padX + 12, verifyTop + (verifyCardH - 34) / 2, 34, 34, 10);
    ctx.fillStyle = INK;
    ctx.fill();
    drawShieldIcon(ctx, padX + 29, verifyTop + verifyCardH / 2, GOLD);

    const verifyTextTop = verifyTop + (verifyCardH - verifyLinesH) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0B1F3A';
    ctx.font = `800 7.4px ${FONT_SANS}`;
    ctx.fillText('BOARDING VERIFICATION', verifyTextX, verifyTextTop + 8);

    ctx.fillStyle = '#475569';
    ctx.font = `500 8px ${FONT_SANS}`;
    for (let i = 0; i < verifyLines.length; i++) {
      ctx.fillText(verifyLines[i], verifyTextX, verifyTextTop + 23 + i * 10.5);
    }

    // QR tile
    const tileX = verifyTileX;
    const tileY = verifyTop + 12;
    roundRectPath(ctx, tileX, tileY, verifyTileW, verifyTileH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.stroke();

    const verifyUrl = ticketVerifyUrl(booking.booking_ref);
    const matrix = createQrMatrix(verifyUrl);
    const quiet = 2;
    const totalModules = matrix.size + quiet * 2;
    const qrPx = 100;
    const moduleSize = Math.max(1, Math.floor(qrPx / totalModules));
    const qrDraw = moduleSize * totalModules;
    const qrX = Math.round(tileX + (verifyTileW - qrDraw) / 2);
    const qrY = Math.round(tileY + 8 + (qrPx - qrDraw) / 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX, qrY, qrDraw, qrDraw);
    ctx.fillStyle = INK;
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.data[row * matrix.size + col]) {
          ctx.fillRect(qrX + (col + quiet) * moduleSize, qrY + (row + quiet) * moduleSize, moduleSize, moduleSize);
        }
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0B1F3A';
    ctx.font = `800 8.2px ${FONT_MONO}`;
    ctx.fillText(booking.booking_ref, tileX + verifyTileW / 2, tileY + 8 + 100 + 12);
    ctx.fillStyle = '#64748B';
    ctx.font = `600 5.8px ${FONT_SANS}`;
    ctx.fillText('SCAN TO VERIFY', tileX + verifyTileW / 2, tileY + 8 + 100 + 21);
  } else {
    roundRectPath(ctx, padX, verifyTop, innerW, verifyCardH, 16);
    ctx.fillStyle = info.noteBg;
    ctx.fill();
    ctx.strokeStyle = info.noteBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    roundRectPath(ctx, padX + 12, verifyTop + 14, 30, 30, 9);
    ctx.fillStyle = info.noteIconBg;
    ctx.fill();
    ctx.fillStyle = info.noteIcon;
    ctx.font = `900 14px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('!', padX + 27, verifyTop + 34.5);

    ctx.textAlign = 'left';
    ctx.fillStyle = info.noteTitle;
    ctx.font = `800 9.6px ${FONT_SANS}`;
    ctx.fillText(info.label, padX + 52, verifyTop + 25);
    ctx.fillStyle = info.noteText;
    ctx.font = `500 8px ${FONT_SANS}`;
    ctx.fillText(fitText(ctx, info.message, innerW - 24 - 40 - 12), padX + 52, verifyTop + 39);
  }

  // ── Boarding rules & safety notice under QR ────────────────────────────────
  dashedLine(ctx, padX, innerRight, rulesTop - 1, '#CBD5E1', [3, 3], 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 6.1px ${FONT_SANS}`;
  ctx.fillText('PLEASE ARRIVE AT THE BUS STOP 15 MINUTES BEFORE DEPARTURE.', W / 2, rulesTop + 10);
  ctx.fillText('CARRYING ILLEGAL DRUGS, WEAPONS, OR BANNED ITEMS IS STRICTLY PROHIBITED.', W / 2, rulesTop + 20);
  ctx.fillText('REFUND AVAILABLE UP TO 3 HOURS BEFORE DEPARTURE.', W / 2, rulesTop + 30);

  // ── Support footer below the card ───────────────────────────────────────────
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 7.4px ${FONT_SANS}`;
  ctx.fillText('Need help? Call Ransilu Express Support: +94 11 234 5678', W / 2, footerY);

  return canvas;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export async function setPngDpi(blob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  // PNG signature is 8 bytes; IHDR chunk is 25 bytes (len 4 + type 4 + data 13 + crc 4)
  if (buf.length < 33 || buf[0] !== 0x89 || buf[1] !== 0x50) return blob;
  const ppm = Math.round(dpi * 39.37007874015748);
  const phys = new Uint8Array(21);
  const view = new DataView(phys.buffer);
  view.setUint32(0, 9); // chunk data length
  phys[4] = 0x70; // 'p'
  phys[5] = 0x48; // 'H'
  phys[6] = 0x59; // 'Y'
  phys[7] = 0x73; // 's'
  view.setUint32(8, ppm); // pixels per meter X
  view.setUint32(12, ppm); // pixels per meter Y
  phys[16] = 1; // unit: meter
  view.setUint32(17, crc32(phys.subarray(4, 17)));

  const out = new Uint8Array(buf.length + phys.length);
  out.set(buf.subarray(0, 33), 0);
  out.set(phys, 33);
  out.set(buf.subarray(33), 33 + phys.length);
  return new Blob([out], { type: 'image/png' });
}

function loadLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `${import.meta.env.BASE_URL}images/ransilu-logo.png`;
  });
}

export async function buildSlimTicketJpgBlob(booking: SlimTicketData): Promise<Blob> {
  const logoImg = await loadLogoImage();
  const canvas = buildSlimTicketCanvas(booking, logoImg);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.94)
  );
  if (!blob) throw new Error('Unable to create the ticket image');
  return blob;
}

export async function downloadSlimTicket(booking: SlimTicketData): Promise<void> {
  const blob = await buildSlimTicketJpgBlob(booking);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Ransilu-eTicket-${booking.booking_ref}.jpg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function printSlimTicket(booking: SlimTicketData): void {
  const canvas = buildSlimTicketCanvas(booking);
  const dataUrl = canvas.toDataURL('image/png');
  const win = window.open('', '_blank', 'width=560,height=900');
  if (!win) throw new Error('Please allow pop-ups to print the ticket');
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>Ransilu e-Ticket ${booking.booking_ref}</title><style>@page{margin:4mm}html,body{margin:0;padding:0;background:#fff;height:100%}body{display:flex;align-items:flex-start;justify-content:center}img{width:4.65in;max-width:100%;max-height:96vh;object-fit:contain;height:auto;display:block;margin:0 auto;break-inside:avoid;page-break-inside:avoid}</style></head><body><img id="ticket" src="${dataUrl}" alt="Ransilu e-Ticket"/><script>var i=document.getElementById('ticket');function go(){window.focus();window.print();}if(i.complete){setTimeout(go,150);}else{i.onload=function(){setTimeout(go,150);};}</script></body></html>`
  );
  win.document.close();
}

interface SlimTicketSource {
  booking_ref: string;
  status: string;
  customer_name: string | null;
  customer_phone?: string | null;
  boarding_stop?: string | null;
  dropping_stop?: string | null;
  subtotal_lkr?: number | null;
  service_fee_lkr?: number | null;
  total_amount_lkr: number;
  created_at?: string | null;
  trips?: {
    departure_time?: string | null;
    routes?: { origin: string; destination: string } | null;
    buses?: { name?: string | null; registration_number?: string | null } | null;
  } | null;
  seat_reservations?: Array<{
    seat_number: string;
    status?: string | null;
    passenger_name: string | null;
    passenger_gender: string | null;
    price_lkr: number;
  }> | null;
}

export function dedupeSeatReservations<
  T extends { seat_number: string; status?: string | null }
>(rows: T[] | null | undefined): T[] {
  if (!rows || rows.length === 0) return [];
  const rank = (s?: string | null) =>
    s === 'confirmed' ? 4 : s === 'held' ? 3 : s === 'expired' ? 2 : 1;
  const best = new Map<string, T>();
  for (const r of rows) {
    const prev = best.get(r.seat_number);
    if (!prev || rank(r.status) > rank(prev.status)) {
      best.set(r.seat_number, r);
    }
  }
  return Array.from(best.values());
}

export function slimTicketFromBooking(b: SlimTicketSource): SlimTicketData {
  return {
    booking_ref: b.booking_ref,
    status: b.status,
    customer_name: b.customer_name || 'Passenger',
    customer_phone: b.customer_phone ?? null,
    boarding_stop: b.boarding_stop || null,
    dropping_stop: b.dropping_stop || null,
    subtotal_lkr: b.subtotal_lkr ?? null,
    service_fee_lkr: b.service_fee_lkr ?? null,
    total_amount_lkr: b.total_amount_lkr,
    trip: {
      departure_time: b.trips?.departure_time || b.created_at || '',
      origin: b.trips?.routes?.origin || '—',
      destination: b.trips?.routes?.destination || '—',
      bus_name: b.trips?.buses?.name || null,
      registration_number: b.trips?.buses?.registration_number || null,
    },
    seats: dedupeSeatReservations(b.seat_reservations).map((s) => ({
      seat_number: s.seat_number,
      passenger_name: s.passenger_name,
      passenger_gender: s.passenger_gender === 'male' || s.passenger_gender === 'female' ? s.passenger_gender : null,
      price_lkr: s.price_lkr,
      status: s.status ?? null,
    })),
  };
}
