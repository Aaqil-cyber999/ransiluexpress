import type { Gender } from '../types/booking';
import { formatColomboDate, formatColomboTime, formatLkr } from './format';
import { createQrMatrix, ticketVerifyUrl } from './qr';

export interface SlimTicketData {
  booking_ref: string;
  status: string;
  customer_name: string;
  boarding_stop?: string | null;
  dropping_stop?: string | null;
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
  }>;
}

const FONT_SANS = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const FONT_MONO = 'Consolas, "Courier New", monospace';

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

function dashedLine(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number) {
  ctx.save();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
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

function statusMeta(status: string) {
  if (status === 'confirmed') {
    return { label: 'CONFIRMED', bg: 'rgba(52,211,153,0.16)', border: 'rgba(52,211,153,0.55)', color: '#6EE7B7' };
  }
  if (status === 'cancelled' || status === 'expired' || status === 'failed') {
    return {
      label: status === 'cancelled' ? 'CANCELLED' : 'EXPIRED',
      bg: 'rgba(248,113,113,0.16)',
      border: 'rgba(248,113,113,0.55)',
      color: '#FCA5A5',
    };
  }
  return {
    label: status.replace('_', ' ').toUpperCase(),
    bg: 'rgba(251,191,36,0.16)',
    border: 'rgba(251,191,36,0.55)',
    color: '#FDE68A',
  };
}

export function buildSlimTicketCanvas(booking: SlimTicketData): HTMLCanvasElement {
  const scale = 2;
  const W = 440;
  const cardX = 12;
  const cardW = W - 24;
  const padX = cardX + 18;
  const innerRight = cardX + cardW - 18;
  const headerH = 80;
  const qrPx = 118;
  const seats = booking.seats;
  const stopRows = [
    booking.boarding_stop ? { label: 'BOARDING', value: booking.boarding_stop, color: '#059669' } : null,
    booking.dropping_stop ? { label: 'DROPPING', value: booking.dropping_stop, color: '#E11D48' } : null,
  ].filter((r): r is { label: string; value: string; color: string } => Boolean(r));

  // Compute total height by walking the same sections used for drawing
  const routeTop = 12 + headerH; // 92
  const afterRoute = routeTop + 58; // 150
  const afterInfo = afterRoute + 12 + 52; // 214
  const qrTop = afterInfo + 12; // 226
  const afterQr = qrTop + qrPx + 42; // ref + hint
  const stopsHeight = stopRows.length > 0 ? 10 + stopRows.length * 18 + 6 : 0;
  const seatsTitleTop = afterQr + stopsHeight + 12;
  const seatsRowsTop = seatsTitleTop + 10;
  const totalTop = seatsRowsTop + seats.length * 30 + 8;
  const footerTop = totalTop + 44 + 12;
  const cardBottom = footerTop + 22;
  const H = cardBottom + 12;

  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser');
  ctx.scale(scale, scale);

  // Backdrop + card
  ctx.fillStyle = '#EEF4FB';
  ctx.fillRect(0, 0, W, H);
  roundRectPath(ctx, cardX, 12, cardW, H - 24, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header band (clipped to card)
  ctx.save();
  roundRectPath(ctx, cardX, 12, cardW, H - 24, 18);
  ctx.clip();
  const grad = ctx.createLinearGradient(cardX, 12, cardX + cardW, 12 + headerH);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(0.55, '#1E3A5F');
  grad.addColorStop(1, '#0F2942');
  ctx.fillStyle = grad;
  ctx.fillRect(cardX, 12, cardW, headerH);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FDE68A';
  roundRectPath(ctx, padX, 12 + 18, 26, 26, 8);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 12px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('RE', padX + 13, 12 + 36);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 14px ${FONT_SANS}`;
  ctx.fillText('RANSILU EXPRESS', padX + 36, 12 + 30);
  ctx.fillStyle = '#93C5FD';
  ctx.font = `700 8px ${FONT_SANS}`;
  ctx.fillText('E-TICKET · DIGITAL PASS', padX + 36, 12 + 44);

  const meta = statusMeta(booking.status);
  ctx.font = `800 8.5px ${FONT_SANS}`;
  const badgeW = ctx.measureText(meta.label).width + 18;
  const badgeX = innerRight - badgeW;
  const badgeY = 12 + 22;
  roundRectPath(ctx, badgeX, badgeY, badgeW, 20, 10);
  ctx.fillStyle = meta.bg;
  ctx.fill();
  ctx.strokeStyle = meta.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = meta.color;
  ctx.textAlign = 'center';
  ctx.fillText(meta.label, badgeX + badgeW / 2, badgeY + 13.5);

  // Route
  const routeCode = (name: string) => name.trim().slice(0, 3).toUpperCase();
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 26px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(routeCode(booking.trip.origin), padX, routeTop + 32);
  const originW = ctx.measureText(routeCode(booking.trip.origin)).width;
  ctx.textAlign = 'right';
  ctx.fillText(routeCode(booking.trip.destination), innerRight, routeTop + 32);
  const destW = ctx.measureText(routeCode(booking.trip.destination)).width;

  ctx.fillStyle = '#64748B';
  ctx.font = `600 9.5px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, booking.trip.origin, cardW / 2 - 40), padX, routeTop + 48);
  ctx.textAlign = 'right';
  ctx.fillText(fitText(ctx, booking.trip.destination, cardW / 2 - 40), innerRight, routeTop + 48);

  // Dashed route line with duration pill
  const lineLeft = padX + originW + 12;
  const lineRight = innerRight - destW - 12;
  const lineY = routeTop + 24;
  if (lineRight > lineLeft + 40) {
    dashedLine(ctx, lineLeft, lineRight, lineY);
    if (booking.trip.estimated_duration_mins) {
      const dur = `${Math.floor(booking.trip.estimated_duration_mins / 60)}h ${booking.trip.estimated_duration_mins % 60}m`;
      ctx.font = `800 8px ${FONT_SANS}`;
      const pillW = ctx.measureText(dur).width + 14;
      const pillX = (lineLeft + lineRight) / 2 - pillW / 2;
      roundRectPath(ctx, pillX, lineY - 9, pillW, 18, 9);
      ctx.fillStyle = '#FEF3C7';
      ctx.fill();
      ctx.fillStyle = '#92400E';
      ctx.textAlign = 'center';
      ctx.fillText(dur, pillX + pillW / 2, lineY + 3);
    }
  }

  // Info: date / departs / coach
  dashedLine(ctx, padX, innerRight, afterRoute);
  const infoTop = afterRoute + 12;
  const colW = (innerRight - padX) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `800 7px ${FONT_SANS}`;
  ctx.fillText('DATE', padX, infoTop + 8);
  ctx.fillText('DEPARTS', padX + colW, infoTop + 8);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 10px ${FONT_SANS}`;
  ctx.fillText(formatColomboDate(booking.trip.departure_time), padX, infoTop + 23);
  ctx.fillText(formatColomboTime(booking.trip.departure_time), padX + colW, infoTop + 23);
  ctx.fillStyle = '#64748B';
  ctx.font = `600 8.5px ${FONT_SANS}`;
  const coachLine = [booking.trip.bus_name, booking.trip.registration_number, booking.trip.bus_type]
    .filter(Boolean)
    .join(' · ');
  if (coachLine) {
    ctx.fillText(fitText(ctx, coachLine, innerRight - padX), padX, infoTop + 40);
  }
  dashedLine(ctx, padX, innerRight, afterInfo);

  // QR block
  const verifyUrl = ticketVerifyUrl(booking.booking_ref);
  const matrix = createQrMatrix(verifyUrl);
  const quiet = 2;
  const totalModules = matrix.size + quiet * 2;
  const moduleSize = Math.max(1, Math.floor(qrPx / totalModules));
  const qrDraw = moduleSize * totalModules;
  const qrX = Math.round((W - qrDraw) / 2);
  const qrY = qrTop + Math.round((qrPx - qrDraw) / 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX, qrY, qrDraw, qrDraw);
  ctx.fillStyle = '#0F172A';
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (matrix.data[row * matrix.size + col]) {
        ctx.fillRect(qrX + (col + quiet) * moduleSize, qrY + (row + quiet) * moduleSize, moduleSize, moduleSize);
      }
    }
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 15px ${FONT_MONO}`;
  ctx.fillText(booking.booking_ref, W / 2, qrTop + qrPx + 20);
  ctx.fillStyle = '#64748B';
  ctx.font = `600 8px ${FONT_SANS}`;
  ctx.fillText('Scan with a phone camera to view your ticket', W / 2, qrTop + qrPx + 33);

  // Boarding / dropping
  let y = afterQr;
  if (stopRows.length > 0) {
    y += 10;
    for (const row of stopRows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = row.color;
      ctx.font = `800 7.5px ${FONT_SANS}`;
      ctx.fillText(row.label, padX, y + 8);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 9.5px ${FONT_SANS}`;
      ctx.fillText(fitText(ctx, row.value, innerRight - padX - 70), innerRight, y + 8);
      y += 18;
    }
    y += 6;
  }

  // Passengers & seats
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `800 7.5px ${FONT_SANS}`;
  ctx.fillText('PASSENGERS & SEATS', padX, seatsTitleTop + 8);

  y = seatsRowsTop;
  for (const seat of seats) {
    const isFemale = seat.passenger_gender === 'female';
    roundRectPath(ctx, padX, y + 4, 32, 21, 6);
    ctx.fillStyle = isFemale ? '#DB2777' : '#2563EB';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 9px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`#${seat.seat_number}`, padX + 16, y + 18.5);

    const priceText = formatLkr(seat.price_lkr);
    ctx.font = `800 9.5px ${FONT_SANS}`;
    const priceW = ctx.measureText(priceText).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 10px ${FONT_SANS}`;
    const nameMax = innerRight - padX - 40 - priceW - 12;
    const name = fitText(ctx, `${seat.passenger_name || booking.customer_name || 'Passenger'}${isFemale ? ' ♀' : ' ♂'}`, nameMax);
    ctx.fillText(name, padX + 40, y + 18.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 9.5px ${FONT_SANS}`;
    ctx.fillText(priceText, innerRight, y + 18.5);
    y += 30;
  }

  // Total strip
  roundRectPath(ctx, padX, totalTop, innerRight - padX, 44, 12);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = `800 8.5px ${FONT_SANS}`;
  ctx.fillText(booking.status === 'confirmed' ? 'TOTAL PAID' : 'TOTAL AMOUNT', padX + 14, totalTop + 26.5);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FDE68A';
  ctx.font = `800 16px ${FONT_SANS}`;
  ctx.fillText(formatLkr(booking.total_amount_lkr), innerRight - 14, totalTop + 28);

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 7.5px ${FONT_SANS}`;
  ctx.fillText('Show this pass and a valid ID at boarding · Ransilu Express · +94 11 234 5678', W / 2, footerTop + 10);

  return canvas;
}

export async function downloadSlimTicket(booking: SlimTicketData): Promise<void> {
  const canvas = buildSlimTicketCanvas(booking);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to create the ticket image');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Ransilu-eTicket-${booking.booking_ref}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
