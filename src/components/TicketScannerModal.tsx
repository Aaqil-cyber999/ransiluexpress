import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Bus,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { parseTicketRef } from '../lib/qr';
import { formatColomboDate, formatColomboTime, formatDuration, formatLkr } from '../lib/format';
import type { VerifiedTicket } from '../types/booking';

interface TicketScannerModalProps {
  open: boolean;
  onClose: () => void;
  onVerified?: (ticket: VerifiedTicket) => void;
}

const SCAN_INTERVAL_MS = 140;
const FRAME_MAX_SIDE = 640;

function ticketTone(ticket: VerifiedTicket) {
  if (ticket.status === 'confirmed') {
    return {
      label: 'Valid Ticket',
      pill: 'Confirmed',
      icon: CheckCircle2,
      banner: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      sub: 'Confirmed booking — passenger may board.',
    };
  }
  if (ticket.status === 'cancelled') {
    return {
      label: 'Cancelled Ticket',
      pill: 'Cancelled',
      icon: XCircle,
      banner: 'border-red-200 bg-red-50 text-red-700',
      sub: ticket.cancellation_reason ? `Cancelled: ${ticket.cancellation_reason}` : 'This booking has been cancelled.',
    };
  }
  if (ticket.status === 'expired' || ticket.status === 'failed') {
    return {
      label: 'Expired Ticket',
      pill: 'Expired',
      icon: XCircle,
      banner: 'border-red-200 bg-red-50 text-red-700',
      sub: 'This ticket is no longer valid.',
    };
  }
  return {
    label: 'Not Confirmed Yet',
    pill: ticket.status.replace('_', ' '),
    icon: AlertTriangle,
    banner: 'border-amber-200 bg-amber-50 text-amber-900',
    sub: 'Payment is still pending — do not allow boarding until confirmed.',
  };
}

export function TicketScannerModal({ open, onClose, onVerified }: TicketScannerModalProps) {
  const [result, setResult] = useState<VerifiedTicket | null>(null);
  const [manualRef, setManualRef] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef(0);
  const scanningRef = useRef(false);
  const lookupRef = useRef<(raw: string) => Promise<void>>(async () => {});

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  }, []);

  const lookup = useCallback(
    async (raw: string) => {
      const ref = parseTicketRef(raw);
      if (!ref) {
        setLookupError('Enter a valid booking reference (e.g. RE-AB12CD34).');
        return;
      }
      setBusy(true);
      setLookupError(null);
      const { data, error } = await supabase.rpc('verify_ticket', { p_booking_ref: ref });
      setBusy(false);
      if (error) {
        setLookupError('Could not verify the ticket. Please try again.');
        return;
      }
      if (!data) {
        setLookupError(`No ticket found for ${ref}.`);
        return;
      }
      const ticket = data as VerifiedTicket;
      setResult(ticket);
      onVerified?.(ticket);
    },
    [onVerified]
  );

  useEffect(() => {
    lookupRef.current = lookup;
  }, [lookup]);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setManualRef('');
    setLookupError(null);
    setCameraError(null);
  }, [open]);

  useEffect(() => {
    if (!open || result) {
      stopCamera();
      return;
    }
    let cancelled = false;
    setCameraError(null);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera is not available on this device. Enter the booking reference below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // autoplay may reject until frames arrive; scanning waits for readyState
        }
        if (cancelled) return;
        setCameraReady(true);
        scanningRef.current = true;

        const tick = () => {
          if (!scanningRef.current) return;
          const v = videoRef.current;
          if (v && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            const canvas = canvasRef.current || (canvasRef.current = document.createElement('canvas'));
            const scale = Math.min(1, FRAME_MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
            const w = Math.max(1, Math.round(v.videoWidth * scale));
            const h = Math.max(1, Math.round(v.videoHeight * scale));
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, w, h);
              const img = ctx.getImageData(0, 0, w, h);
              const code = jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' });
              if (code?.data) {
                const ref = parseTicketRef(code.data);
                if (ref) {
                  scanningRef.current = false;
                  void lookupRef.current(ref);
                  return;
                }
              }
            }
          }
          timerRef.current = window.setTimeout(tick, SCAN_INTERVAL_MS);
        };
        timerRef.current = window.setTimeout(tick, SCAN_INTERVAL_MS);
      } catch (err) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          setCameraError('Camera permission denied. Allow camera access or enter the booking reference below.');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          setCameraError('No camera found on this device. Enter the booking reference below.');
        } else {
          setCameraError('Unable to start the camera. Enter the booking reference below.');
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, result, stopCamera]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    void lookup(manualRef);
  };

  const scanNext = () => {
    setLookupError(null);
    setManualRef('');
    setCameraError(null);
    setResult(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-[3px] sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Scan ticket QR"
    >
      <div className="my-6 w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-fade-in">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[#0B1F3A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10">
              <ScanLine className="h-4.5 w-4.5 text-[#FDE68A]" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold tracking-tight">Scan Ticket QR</h3>
              <p className="text-[11px] font-medium text-slate-300">
                Scan a passenger&apos;s e-ticket QR to verify the booking
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition hover:bg-white/20 active:scale-90"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {result ? (
            <VerifiedResult ticket={result} />
          ) : (
            <>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
                <video
                  ref={videoRef}
                  className="h-full w-full object-cover"
                  playsInline
                  muted
                  aria-label="Camera preview"
                />
                {!cameraError && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative h-[58%] w-[58%] max-w-[260px] rounded-2xl border-2 border-[#FDE68A]/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]">
                      <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl-lg border-l-4 border-t-4 border-[#FDE68A]" />
                      <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr-lg border-r-4 border-t-4 border-[#FDE68A]" />
                      <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 rounded-bl-lg border-b-4 border-l-4 border-[#FDE68A]" />
                      <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-br-lg border-b-4 border-r-4 border-[#FDE68A]" />
                    </div>
                  </div>
                )}
                {!cameraError && (
                  <span className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-950/70 px-3 py-1 text-[11px] font-semibold text-white">
                    <span className={`h-1.5 w-1.5 rounded-full ${cameraReady ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'}`} />
                    {cameraReady ? 'Point the camera at the ticket QR' : 'Starting camera…'}
                  </span>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900 px-6 text-center">
                    <QrCode className="h-9 w-9 text-slate-500" />
                    <p className="text-xs font-semibold text-slate-200">{cameraError}</p>
                  </div>
                )}
              </div>

              {cameraError && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraError(null);
                    setResult(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-95"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Try camera again
                </button>
              )}

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">or enter reference</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form onSubmit={submitManual} className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="RE-AB12CD34"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full flex-1 rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm uppercase tracking-wide text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/5"
                  aria-label="Booking reference"
                />
                <button
                  type="submit"
                  disabled={busy || manualRef.trim().length < 4}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#0B1F3A] px-4 text-xs font-semibold text-white transition hover:bg-[#16325B] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" />
                  {busy ? 'Checking…' : 'Look up'}
                </button>
              </form>
            </>
          )}

          {lookupError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{lookupError}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
          {result ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.97]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={scanNext}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#16325B] active:scale-[0.97]"
              >
                <ScanLine className="h-3.5 w-3.5" />
                Scan Next Ticket
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.97]"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function VerifiedResult({ ticket }: { ticket: VerifiedTicket }) {
  const tone = ticketTone(ticket);
  const StatusIcon = tone.icon;
  return (
    <div className="space-y-3">
      <div className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 ${tone.banner}`}>
        <StatusIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-extrabold">{tone.label}</p>
          <p className="text-[11px] font-medium">{tone.sub}</p>
        </div>
        <span className="ml-auto shrink-0 rounded-full border border-current/20 bg-white/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
          {tone.pill}
        </span>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base font-extrabold tracking-tight text-slate-900">
            {ticket.trip.origin} → {ticket.trip.destination}
          </p>
          <p className="shrink-0 rounded-lg bg-[#0B1F3A] px-2.5 py-1 font-mono text-xs font-bold text-[#FDE68A]">
            {ticket.booking_ref}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <p className="flex items-center gap-1.5 text-slate-600">
            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold text-slate-800">{formatColomboDate(ticket.trip.departure_time)}</span>
          </p>
          <p className="flex items-center gap-1.5 text-slate-600">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold text-slate-800">
              {formatColomboTime(ticket.trip.departure_time)}
              {ticket.trip.estimated_duration_mins ? ` · ${formatDuration(ticket.trip.estimated_duration_mins)}` : ''}
            </span>
          </p>
          <p className="col-span-2 flex items-center gap-1.5 text-slate-600">
            <Bus className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold text-slate-800">
              {ticket.trip.bus_name} · {ticket.trip.registration_number}
              {ticket.trip.bus_type ? ` · ${ticket.trip.bus_type}` : ''}
            </span>
          </p>
          {ticket.boarding_stop && (
            <p className="col-span-2 flex items-center gap-1.5 text-slate-600">
              <MapPin className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-slate-500">Board</span>
              <span className="font-semibold text-slate-800">{ticket.boarding_stop}</span>
            </p>
          )}
          {ticket.dropping_stop && (
            <p className="col-span-2 flex items-center gap-1.5 text-slate-600">
              <MapPin className="h-3.5 w-3.5 text-rose-500" />
              <span className="text-slate-500">Drop</span>
              <span className="font-semibold text-slate-800">{ticket.dropping_stop}</span>
            </p>
          )}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Passengers · {ticket.seats.length} {ticket.seats.length === 1 ? 'seat' : 'seats'}
        </p>
        <div className="space-y-1.5">
          {ticket.seats.map((s) => {
            const isFemale = s.passenger_gender === 'female';
            return (
              <div
                key={s.seat_number}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  isFemale ? 'border-[#DB2777]/40 bg-[#FCE7F3]/60' : 'border-[#2563EB]/40 bg-[#DBEAFE]/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-10 min-w-[46px] shrink-0 flex-col items-center justify-center rounded-xl px-2 text-white shadow-sm ${
                      isFemale ? 'bg-[#DB2777]' : 'bg-[#2563EB]'
                    }`}
                  >
                    <span className="text-[7.5px] font-bold uppercase leading-none tracking-[0.12em] opacity-85">
                      Seat
                    </span>
                    <span className="mt-0.5 font-display text-sm font-extrabold leading-none tabular-nums">
                      {s.seat_number}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      {s.passenger_name || ticket.customer_name || 'Passenger'}
                    </p>
                    <p className={`text-[10px] font-bold ${isFemale ? 'text-[#9D174D]' : 'text-[#1E40AF]'}`}>
                      {isFemale ? 'Female ♀' : 'Male ♂'}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-extrabold text-slate-900">{formatLkr(s.price_lkr)}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-white">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
          {ticket.status === 'confirmed' ? 'Total paid' : 'Total amount'}
        </span>
        <span className="text-sm font-extrabold text-[#FDE68A]">{formatLkr(ticket.total_amount_lkr)}</span>
      </div>

      {ticket.status === 'confirmed' && ticket.confirmed_at && (
        <p className="text-[10px] font-semibold text-slate-500">
          Confirmed on {formatColomboDate(ticket.confirmed_at)} at {formatColomboTime(ticket.confirmed_at)}
        </p>
      )}
      {ticket.status === 'cancelled' && ticket.cancelled_at && (
        <p className="text-[10px] font-semibold text-red-600">
          Cancelled on {formatColomboDate(ticket.cancelled_at)} at {formatColomboTime(ticket.cancelled_at)}
        </p>
      )}
    </div>
  );
}

export default TicketScannerModal;
