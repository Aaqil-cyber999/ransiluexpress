import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import html2canvas from 'html2canvas-pro';
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Phone,
  Printer,
  Share2,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { getBookingSessionToken, invokeEdgeFunction, supabase } from '../lib/supabase';
import {
  formatColomboDate,
  formatColomboTime,
  formatDuration,
  formatLkr,
} from '../lib/format';
import { ticketVerifyUrl } from '../lib/qr';
import { buildSlimTicketJpgBlob } from '../lib/slimTicket';
import { BookingStepper } from '../components/BookingStepper';
import { BusLoader } from '../components/BusLoader';
import { QrCode } from '../components/QrCode';
import type { BookingDetails } from '../types/booking';

const routeCode = (name: string) => name.trim().slice(0, 3).toUpperCase();

export default function TicketPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const navigate = useNavigate();
  const sessionToken = useMemo(() => getBookingSessionToken(), []);

  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const ticketRef = useRef<HTMLDivElement | null>(null);

  const loadBooking = async () => {
    if (!bookingId) return;
    setLoading(true);
    const { data, error: rpcErr } = await supabase.rpc('get_booking_details', {
      p_booking_id: bookingId,
      p_session_token: sessionToken,
    });
    setLoading(false);
    if (rpcErr) {
      setError(rpcErr.message);
    } else if (!data) {
      setError('Booking not found.');
    } else {
      setBooking(data as BookingDetails);
    }
  };

  useEffect(() => {
    loadBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const handleCancel = async () => {
    if (!booking || !window.confirm('Are you sure you want to cancel this reservation?')) return;
    setCancelling(true);
    const res = await invokeEdgeFunction('cancel-booking', {
      bookingId: booking.id,
      sessionToken,
      reason: 'Cancelled by customer',
    });
    setCancelling(false);
    if (res.error) {
      setError(res.error);
    } else {
      await loadBooking();
    }
  };

  const captureTicketJpgBlob = async (): Promise<Blob> => {
    const node = ticketRef.current;
    if (!node) {
      return buildSlimTicketJpgBlob(booking!);
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }

    const TARGET_W = 446; // Exact 4.65in at 96 DPI (matches preview & print width)
    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = '-99999px';
    wrapper.style.top = '0';
    wrapper.style.width = `${TARGET_W}px`;
    wrapper.style.padding = '0';
    wrapper.style.margin = '0';
    wrapper.style.background = '#ffffff';
    wrapper.style.zIndex = '-1';
    wrapper.style.pointerEvents = 'none';

    const clone = node.cloneNode(true) as HTMLDivElement;
    clone.style.width = `${TARGET_W}px`;
    clone.style.maxWidth = `${TARGET_W}px`;
    clone.style.minWidth = `${TARGET_W}px`;
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    clone.style.transform = 'none';
    clone.style.animation = 'none';
    clone.style.backdropFilter = 'none';
    (clone.style as unknown as Record<string, string>).webkitBackdropFilter = 'none';
    clone.style.backgroundColor = '#ffffff';
    clone.style.opacity = '1';
    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    try {
      const imgs = Array.from(clone.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) =>
          img.complete && img.naturalWidth > 0
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              })
        )
      );

      const ticketCanvas = await html2canvas(clone, {
        scale: 2, // Crisp 2x rendering of exact 4.65in ticket
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        width: TARGET_W,
        windowWidth: 1024,
      });

      // Place the exact 4.65in ticket cleanly centered near the top of a white A4 sheet
      // (8.27 x 11.69 in at 192 DPI = 1588 x 2246 px) so viewers/printers never stretch or overflow it.
      const A4_W = 1588;
      const A4_H = 2246;
      const a4Canvas = document.createElement('canvas');
      a4Canvas.width = A4_W;
      a4Canvas.height = A4_H;
      const ctx = a4Canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, A4_W, A4_H);

      // Keep exact 4.65in width (892px at 192 DPI), scaling down only if an unusually tall multi-seat ticket exceeds A4 height
      const targetTicketW = Math.round(4.65 * 192);
      const rawRatio = ticketCanvas.height / ticketCanvas.width;
      const maxTicketH = A4_H - 160;
      let drawW = targetTicketW;
      let drawH = Math.round(drawW * rawRatio);
      if (drawH > maxTicketH) {
        drawH = maxTicketH;
        drawW = Math.round(drawH / rawRatio);
      }
      const drawX = Math.round((A4_W - drawW) / 2);
      const drawY = 80;

      ctx.drawImage(ticketCanvas, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        a4Canvas.toBlob(resolve, 'image/jpeg', 0.94)
      );
      if (!blob) throw new Error('Unable to generate JPG');
      return blob;
    } finally {
      wrapper.remove();
    }
  };

  const handleDownload = async () => {
    if (!booking || downloading) return;
    setDownloading(true);
    try {
      let blob: Blob;
      try {
        blob = await captureTicketJpgBlob();
      } catch {
        blob = await buildSlimTicketJpgBlob(booking);
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Ransilu-eTicket-${booking.booking_ref}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      window.alert('Could not download the ticket. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    if (!booking || sharing) return;
    setSharing(true);
    try {
      let blob: Blob;
      try {
        blob = await captureTicketJpgBlob();
      } catch {
        blob = await buildSlimTicketJpgBlob(booking);
      }
      const fileName = `Ransilu-eTicket-${booking.booking_ref}.jpg`;
      const file = new File([blob], fileName, { type: 'image/jpeg' });

      if (
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Ransilu Express E-Ticket (${booking.booking_ref})`,
          files: [file],
        });
        return;
      }

      // Desktop/unsupported browser fallback: download the ticket image directly
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        window.alert('Could not share the ticket image. Please try Download Ticket instead.');
      }
    } finally {
      setSharing(false);
    }
  };

  if (loading) {
    return <BusLoader message="Loading your e-ticket…" fullScreen />;
  }

  if (error || !booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <p className="text-base font-semibold text-[#171717]">{error || 'Unable to load booking'}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Search
        </Link>
      </div>
    );
  }

  const isConfirmed = booking.status === 'confirmed';
  const isVoid = booking.status === 'cancelled' || booking.status === 'expired';
  const statusLabel = isConfirmed
    ? 'Confirmed'
    : booking.status === 'cancelled'
      ? 'Cancelled'
      : booking.status === 'expired'
        ? 'Expired'
        : (() => {
            const raw = booking.status.replace(/_/g, ' ');
            return raw.charAt(0).toUpperCase() + raw.slice(1);
          })();
  const noticeMessage = isVoid
    ? booking.status === 'cancelled'
      ? 'This booking has been cancelled and is not valid for boarding.'
      : 'This booking expired and is not valid for boarding.'
    : booking.status === 'payment_verifying'
      ? 'Payment verification is in progress. Do not board until this booking is confirmed.'
      : 'Payment is still pending. Do not board until this booking is confirmed.';

  const statusPillClass = isConfirmed
    ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
    : isVoid
      ? 'border-red-400/30 bg-red-400/15 text-red-300'
      : 'border-amber-400/30 bg-amber-400/15 text-[#FDE68A]';

  const seatCount = booking.seats.length;

  return (
    <div className="ticket-print-shell mx-auto max-w-3xl px-4 py-8 sm:px-6 animate-fade-in">
      {isConfirmed && (
        <div className="no-print">
          <BookingStepper currentStep={7} />
        </div>
      )}

      <div className="mx-auto mt-4 flex w-full max-w-[4.65in] flex-wrap items-center justify-between gap-2 no-print">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          className="inline-flex items-center gap-1 rounded-full liquid-glass px-3 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#0F172A] transition hover:bg-white/70 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-1.5 sm:gap-2">
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0F172A] px-3 py-1.5 text-[11px] sm:px-4 sm:py-2 sm:text-xs font-bold text-[#FDE68A] shadow-sm transition-all hover:bg-[#1E3A5F] active:scale-95 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{downloading ? 'Preparing…' : 'Download Ticket'}</span>
        </button>
        <button
          type="button"
          disabled={sharing}
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-emerald-800 hover:bg-emerald-100 active:scale-95 disabled:opacity-60"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{sharing ? 'Preparing…' : 'Share'}</span>
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-full liquid-glass px-3 py-1.5 text-[11px] sm:px-4 sm:py-2 sm:text-xs font-bold text-[#2c3e50] hover:bg-white/60"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Ticket</span>
        </button>
        {isConfirmed && (
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50/90 px-3 py-1.5 text-[11px] sm:px-4 sm:py-2 sm:text-xs font-bold text-red-700 backdrop-blur-md hover:bg-red-100 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>{cancelling ? 'Cancelling…' : 'Cancel Booking'}</span>
          </button>
        )}
        </div>
      </div>

      <div
        ref={ticketRef}
        className="ticket-print-card relative mx-auto mt-3 w-full max-w-[4.65in] overflow-hidden rounded-3xl border border-slate-300/90 liquid-glass shadow-[0_24px_60px_rgba(44,62,80,0.18)] animate-fade-in print:w-[4.65in] print:max-w-[4.65in] print:border print:border-slate-300"
      >
        {/* Top Midnight Sapphire Stub */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f2942] px-5 py-5 text-white sm:px-7 sm:py-6 [print-color-adjust:exact]">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-[#FDE68A]/10 blur-3xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center rounded-xl bg-white px-2 sm:px-2.5 py-1 shadow-sm">
                <img
                  src={`${import.meta.env.BASE_URL}images/ransilu-logo.png`}
                  alt="Ransilu Express"
                  className="h-6 sm:h-7 w-auto object-contain"
                />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/80">
                  E-Ticket · Digital Pass
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${statusPillClass}`}
              >
                {isConfirmed ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : isVoid ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                {statusLabel}
              </span>
            </div>
          </div>

          <div className="relative mt-5 flex items-center gap-2 sm:gap-4">
            <div className="min-w-0">
              <p className="font-display text-2xl min-[380px]:text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">
                {routeCode(booking.trip.origin)}
              </p>
              <p className="mt-1.5 truncate text-[11px] font-semibold text-sky-200/80">
                {booking.trip.origin}
              </p>
            </div>
            <div className="flex flex-1 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDE68A]" />
              <div className="h-px flex-1 border-t border-dashed border-white/30" />
              <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-[#FDE68A]">
                {formatDuration(booking.trip.estimated_duration_mins)}
              </span>
              <div className="h-px flex-1 border-t border-dashed border-white/30" />
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDE68A]" />
            </div>
            <div className="min-w-0 text-right">
              <p className="font-display text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">
                {routeCode(booking.trip.destination)}
              </p>
              <p className="mt-1.5 truncate text-[11px] font-semibold text-sky-200/80">
                {booking.trip.destination}
              </p>
            </div>
          </div>

          <div className="relative mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 sm:grid-cols-3">
            <div className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FDE68A]" />
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-sky-200/70">Date</p>
                <p className="text-xs font-bold text-white">{formatColomboDate(booking.trip.departure_time)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FDE68A]" />
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-sky-200/70">Departs</p>
                <p className="text-xs font-bold text-white">{formatColomboTime(booking.trip.departure_time)}</p>
              </div>
            </div>
            <div className="col-span-2 flex items-start gap-2 sm:col-span-1">
              <Bus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FDE68A]" />
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-sky-200/70">Coach</p>
                <p className="text-xs font-bold text-white">
                  {booking.trip.bus_name} · {booking.trip.registration_number}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Perforated Ticket Cutout Divider */}
        <div className="relative flex items-center">
          <span className="absolute -left-3 h-6 w-6 rounded-full bg-[#e9f1f9] shadow-inner dark:bg-[#0b1120]" />
          <div className="mx-5 my-0 h-px w-full border-t-2 border-dashed border-[#94a3b8]/55" />
          <span className="absolute -right-3 h-6 w-6 rounded-full bg-[#e9f1f9] shadow-inner dark:bg-[#0b1120]" />
        </div>

        {/* Body */}
        <div className="space-y-5 bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F172A] text-[#FDE68A]">
                <Ticket className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-display text-sm font-extrabold text-[#0F172A]">
                  Passenger &amp; Seat Details
                </h2>
                <p className="text-[11px] font-medium text-[#64748B]">
                  {formatColomboTime(booking.trip.departure_time)} · {booking.trip.bus_type}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {seatCount > 1 && (
                <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-[11px] font-bold text-[#334155]">
                  {seatCount} seats
                </span>
              )}
              <span className="rounded-full bg-[#0F172A] px-3 py-1 font-mono text-[11px] font-bold text-[#FDE68A]">
                {booking.booking_ref}
              </span>
            </div>
          </div>

          {(booking.boarding_stop || booking.dropping_stop) && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {booking.boarding_stop && (
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    <MapPin className="h-3 w-3 text-emerald-600" />
                    Boarding Point
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#0F172A]">{booking.boarding_stop}</p>
                </div>
              )}
              {booking.dropping_stop && (
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    <MapPin className="h-3 w-3 text-rose-500" />
                    Dropping Point
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#0F172A]">{booking.dropping_stop}</p>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            {booking.seats.map((s) => {
              const isFemale = s.passenger_gender === 'female';
              return (
                <div
                  key={s.seat_number}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                    isFemale
                      ? 'border-[#DB2777]/45 bg-[#FCE7F3]/75'
                      : 'border-[#2563EB]/45 bg-[#DBEAFE]/75'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`inline-flex h-11 min-w-[48px] shrink-0 flex-col items-center justify-center rounded-xl px-2.5 text-white shadow-sm ${
                        isFemale ? 'bg-[#DB2777]' : 'bg-[#2563EB]'
                      }`}
                    >
                      <span className="text-[8px] font-bold uppercase leading-none tracking-[0.12em] opacity-85">
                        Seat
                      </span>
                      <span className="mt-0.5 font-display text-sm font-extrabold leading-none tabular-nums">
                        {s.seat_number}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#0F172A]">
                        {s.passenger_name || booking.customer_name || 'Passenger'}
                      </p>
                      <p
                        className={`text-[11px] font-bold ${
                          isFemale ? 'text-[#9D174D]' : 'text-[#1E40AF]'
                        }`}
                      >
                        {isFemale ? 'Female Passenger ♀' : 'Male Passenger ♂'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-extrabold text-[#0F172A]">{formatLkr(s.price_lkr)}</p>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      {s.status}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Fare Summary */}
          <div className="rounded-2xl bg-[#0F172A] px-5 py-4 text-[#ECF0F1] [print-color-adjust:exact]">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Base Fare ({seatCount} × {formatLkr(booking.trip.price_lkr)})</span>
              <span className="font-semibold text-[#ECF0F1]">{formatLkr(booking.subtotal_lkr)}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Bank &amp; Service Fee</span>
              <span className="font-semibold text-[#ECF0F1]">{formatLkr(booking.service_fee_lkr)}</span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-dashed border-white/20 pt-3">
              <span className="text-sm font-extrabold text-white">Total Payable</span>
              <span className="font-display text-xl font-extrabold text-[#FDE68A]">
                {formatLkr(booking.total_amount_lkr)}
              </span>
            </div>
          </div>

          {/* Boarding Verification Pass */}
          {isConfirmed && (
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#CBD5E1] bg-gradient-to-r from-[#F8FAFC] to-[#EEF4FB] p-4 sm:flex-row sm:items-center sm:p-5 [print-color-adjust:exact]">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[#FDE68A]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#0B1F3A]">
                    Boarding Verification
                  </p>
                  <p className="mt-1 text-xs font-medium leading-relaxed text-[#475569]">
                    Present this QR code or booking reference{' '}
                    <span className="font-mono font-bold text-[#0F172A]">{booking.booking_ref}</span> with a
                    valid NIC / Passport to the conductor 15 minutes before departure.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-center rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
                <QrCode value={ticketVerifyUrl(booking.booking_ref)} size={112} />
                <span className="mt-1 font-mono text-[11px] font-bold tracking-wider text-[#0B1F3A]">
                  {booking.booking_ref}
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Scan to verify
                </span>
              </div>
            </div>
          )}

          {/* Status notice for non-confirmed bookings */}
          {!isConfirmed && (
            <div
              className={`flex items-start gap-3 rounded-2xl border p-4 [print-color-adjust:exact] ${
                isVoid ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isVoid ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <p
                  className={`text-[11px] font-extrabold uppercase tracking-[0.16em] ${
                    isVoid ? 'text-red-800' : 'text-amber-800'
                  }`}
                >
                  {statusLabel}
                </p>
                <p
                  className={`mt-1 text-xs font-medium leading-relaxed ${
                    isVoid ? 'text-red-700' : 'text-amber-700'
                  }`}
                >
                  {noticeMessage}
                </p>
              </div>
            </div>
          )}

          {/* Boarding Rules & Safety Notice */}
          <div className="border-t border-dashed border-[#CBD5E1] pt-3 text-left text-[9px] font-semibold uppercase leading-relaxed tracking-[0.06em] text-[#64748B]">
            <p>Please arrive at the bus stop 15 minutes before departure.</p>
            <p>Carrying illegal drugs, weapons, or banned items is strictly prohibited.</p>
            <p>Refund available up to 3 hours before departure.</p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] no-print">
        <span className="flex items-center gap-1.5">
          <Phone className="h-3.5 w-3.5 text-[#0F172A]" />
          Need help? Call Ransilu Express Support: +94 11 234 5678
        </span>
        <Link to="/" className="font-semibold text-[#0F172A] hover:underline no-print">
          Book Another Journey →
        </Link>
      </div>
    </div>
  );
}
