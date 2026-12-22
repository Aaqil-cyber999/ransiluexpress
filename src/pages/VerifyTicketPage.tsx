import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatDuration, formatLkr } from '../lib/format';
import { BusLoader } from '../components/BusLoader';
import type { VerifiedTicket } from '../types/booking';

const routeCode = (name: string) => name.trim().slice(0, 3).toUpperCase();

export default function VerifyTicketPage() {
  const { bookingRef } = useParams<{ bookingRef: string }>();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState<VerifiedTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      if (!bookingRef) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const { data, error: rpcErr } = await supabase.rpc('verify_ticket', {
        p_booking_ref: bookingRef,
      });
      if (!mounted) return;
      if (rpcErr) setError(rpcErr.message);
      else setTicket((data as VerifiedTicket | null) || null);
      setLoading(false);
    }
    load();
    return () => {
      mounted = false;
    };
  }, [bookingRef]);

  if (loading) {
    return <BusLoader message="Verifying ticket…" fullScreen />;
  }

  if (error || !ticket) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center animate-fade-in">
        <div className="rounded-3xl liquid-glass p-7">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <XCircle className="h-7 w-7" />
          </span>
          <h1 className="mt-4 font-display text-xl font-extrabold text-[#0F172A]">Ticket not found</h1>
          <p className="mt-1 text-xs font-medium text-[#64748B]">
            {error || `No booking matches reference ${bookingRef || ''}.`}
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-bold text-white transition active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            Ransilu Express Home
          </Link>
        </div>
      </div>
    );
  }

  const isConfirmed = ticket.status === 'confirmed';
  const isCancelled = ticket.status === 'cancelled';
  const isDead = ticket.status === 'expired' || ticket.status === 'failed';

  const tone = isConfirmed
    ? { label: 'Valid Ticket', icon: CheckCircle2, pill: 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300', banner: 'border-emerald-200 bg-emerald-50 text-emerald-800', sub: 'Confirmed booking — passenger may board.' }
    : isCancelled
      ? { label: 'Cancelled Ticket', icon: XCircle, pill: 'border-red-400/30 bg-red-400/15 text-red-300', banner: 'border-red-200 bg-red-50 text-red-700', sub: ticket.cancellation_reason ? `Cancelled: ${ticket.cancellation_reason}` : 'This booking has been cancelled.' }
      : isDead
        ? { label: 'Expired Ticket', icon: XCircle, pill: 'border-red-400/30 bg-red-400/15 text-red-300', banner: 'border-red-200 bg-red-50 text-red-700', sub: 'This ticket is no longer valid.' }
        : { label: 'Not Confirmed Yet', icon: AlertTriangle, pill: 'border-amber-400/30 bg-amber-400/15 text-[#FDE68A]', banner: 'border-amber-200 bg-amber-50 text-amber-900', sub: 'Payment is still pending — do not board until confirmed.' };
  const StatusIcon = tone.icon;

  return (
    <div className="mx-auto max-w-md px-4 py-8 animate-fade-in">
      <div className="mb-3 flex items-center">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          className="inline-flex items-center gap-1.5 rounded-full liquid-glass px-3.5 py-2 text-xs font-bold text-[#0F172A] transition hover:bg-white/70 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
      </div>
      <div className="relative overflow-hidden rounded-3xl liquid-glass shadow-[0_24px_60px_rgba(44,62,80,0.18)]">
        {/* Dark stub */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f2942] px-5 py-5 text-white">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10">
                <Bus className="h-4.5 w-4.5 text-[#FDE68A]" />
              </span>
              <div>
                <p className="font-display text-[11px] font-extrabold uppercase tracking-[0.2em] text-white">
                  Ransilu Express
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/70">
                  QR Ticket Verification
                </p>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${tone.pill}`}>
              <StatusIcon className="h-3.5 w-3.5" />
              {ticket.status === 'confirmed' ? 'Confirmed' : isCancelled ? 'Cancelled' : isDead ? 'Expired' : ticket.status.replace('_', ' ')}
            </span>
          </div>

          <div className="relative mt-4 flex items-center gap-4">
            <div className="min-w-0">
              <p className="font-display text-3xl font-extrabold leading-none tracking-tight">
                {routeCode(ticket.trip.origin)}
              </p>
              <p className="mt-1.5 truncate text-[11px] font-semibold text-sky-200/80">{ticket.trip.origin}</p>
            </div>
            <div className="flex flex-1 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDE68A]" />
              <div className="h-px flex-1 border-t border-dashed border-white/30" />
              {ticket.trip.estimated_duration_mins ? (
                <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-[#FDE68A]">
                  {formatDuration(ticket.trip.estimated_duration_mins)}
                </span>
              ) : null}
              <div className="h-px flex-1 border-t border-dashed border-white/30" />
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDE68A]" />
            </div>
            <div className="min-w-0 text-right">
              <p className="font-display text-3xl font-extrabold leading-none tracking-tight">
                {routeCode(ticket.trip.destination)}
              </p>
              <p className="mt-1.5 truncate text-[11px] font-semibold text-sky-200/80">{ticket.trip.destination}</p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center">
          <span className="absolute -left-3 h-6 w-6 rounded-full bg-[#e9f1f9] shadow-inner dark:bg-[#0b1120]" />
          <div className="mx-5 my-0 h-px w-full border-t-2 border-dashed border-[#94a3b8]/55" />
          <span className="absolute -right-3 h-6 w-6 rounded-full bg-[#e9f1f9] shadow-inner dark:bg-[#0b1120]" />
        </div>

        {/* Body */}
        <div className="space-y-4 bg-white p-5">
          <div className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 ${tone.banner}`}>
            <StatusIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-extrabold">{tone.label}</p>
              <p className="text-[11px] font-medium">{tone.sub}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
              <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#64748B]">
                <CalendarDays className="h-3 w-3" /> Date
              </p>
              <p className="mt-0.5 text-xs font-extrabold text-[#0F172A]">{formatColomboDate(ticket.trip.departure_time)}</p>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
              <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#64748B]">
                <Clock className="h-3 w-3" /> Departs
              </p>
              <p className="mt-0.5 text-xs font-extrabold text-[#0F172A]">{formatColomboTime(ticket.trip.departure_time)}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#64748B]">
              <Bus className="h-3 w-3" /> Coach
            </p>
            <p className="mt-0.5 text-xs font-extrabold text-[#0F172A]">
              {ticket.trip.bus_name} · {ticket.trip.registration_number}
            </p>
            <p className="text-[10px] font-semibold text-[#64748B]">{ticket.trip.bus_type}</p>
          </div>

          {(ticket.boarding_stop || ticket.dropping_stop) && (
            <div className="grid grid-cols-1 gap-2">
              {ticket.boarding_stop && (
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] px-3.5 py-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#64748B]">Board</span>
                  <span className="ml-auto text-right text-xs font-bold text-[#0F172A]">{ticket.boarding_stop}</span>
                </div>
              )}
              {ticket.dropping_stop && (
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] px-3.5 py-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#64748B]">Drop</span>
                  <span className="ml-auto text-right text-xs font-bold text-[#0F172A]">{ticket.dropping_stop}</span>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
              Passengers · {ticket.seats.length} {ticket.seats.length === 1 ? 'seat' : 'seats'}
            </p>
            {ticket.seats.map((s) => {
              const isFemale = s.passenger_gender === 'female';
              return (
                <div
                  key={s.seat_number}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                    isFemale ? 'border-[#DB2777]/45 bg-[#FCE7F3]/70' : 'border-[#2563EB]/45 bg-[#DBEAFE]/70'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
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
                      <p className="truncate text-xs font-bold text-[#0F172A]">
                        {s.passenger_name || ticket.customer_name || 'Passenger'}
                      </p>
                      <p className={`text-[10px] font-bold ${isFemale ? 'text-[#9D174D]' : 'text-[#1E40AF]'}`}>
                        {isFemale ? 'Female ♀' : 'Male ♂'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-extrabold text-[#0F172A]">{formatLkr(s.price_lkr)}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[#0F172A] px-4 py-3 text-white">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-[#94A3B8]">Booking Reference</p>
              <p className="font-mono text-sm font-extrabold text-[#FDE68A]">{ticket.booking_ref}</p>
            </div>
            <div className="text-right">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[#94A3B8]">Total</p>
              <p className="font-display text-base font-extrabold text-[#FDE68A]">{formatLkr(ticket.total_amount_lkr)}</p>
            </div>
          </div>

          {ticket.confirmed_at && isConfirmed && (
            <p className="flex items-center gap-1.5 text-[10px] font-semibold text-[#64748B]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Confirmed {formatColomboDate(ticket.confirmed_at)} · {formatColomboTime(ticket.confirmed_at)}
            </p>
          )}
        </div>
      </div>

      <p className="mt-4 text-center text-[10px] font-medium text-[#64748B]">
        Verified instantly from the ticket QR code · Ransilu Express
      </p>
    </div>
  );
}
