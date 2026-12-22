import { useState } from 'react';
import { CheckCircle2, Clock, ListOrdered, Phone, User, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatColomboDate, formatColomboTime } from '../lib/format';

interface WaitlistModalProps {
  open: boolean;
  onClose: () => void;
  tripId: string;
  routeLabel: string;
  departureTime: string;
}

interface JoinedResult {
  queue_position: number;
  seats_needed: number;
  status: string;
  already_joined?: boolean;
}

export function WaitlistModal({
  open,
  onClose,
  tripId,
  routeLabel,
  departureTime,
}: WaitlistModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [seatsNeeded, setSeatsNeeded] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<JoinedResult | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setError('Please enter a valid mobile number.');
      return;
    }
    setSubmitting(true);
    const { data, error: rpcErr } = await supabase.rpc('join_trip_waitlist', {
      p_trip_id: tripId,
      p_customer_name: name.trim(),
      p_customer_phone: phone.trim(),
      p_seats_needed: seatsNeeded,
      p_user_id: user?.id ?? null,
    });
    setSubmitting(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setJoined(data as JoinedResult);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <ListOrdered className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-extrabold text-[#0F172A]">
                Join Waiting List
              </h2>
              <p className="text-[11px] font-medium text-slate-500">
                {routeLabel} · {formatColomboDate(departureTime)} {formatColomboTime(departureTime)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close waiting list"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {joined ? (
          <div className="space-y-4 py-5 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                {joined.already_joined ? 'Already on Waiting List' : 'You Are on the Waiting List'}
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-[#0F172A]">
                Queue #{joined.queue_position}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Requesting <strong>{joined.seats_needed}</strong>{' '}
                {joined.seats_needed === 1 ? 'seat' : 'seats'}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-left text-[11px] leading-relaxed text-amber-900">
              <p className="flex items-center gap-1.5 font-bold">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                How it works
              </p>
              <p className="mt-1">
                If a confirmed passenger cancels, we&apos;ll SMS you a booking link. You&apos;ll have{' '}
                <strong>15 minutes</strong> to accept and pay before the seat moves to the next person.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-xl bg-[#0F172A] px-4 py-3 text-sm font-bold text-white hover:bg-[#1E3A5F]"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] font-medium leading-relaxed text-amber-900">
              Joining the waiting list does <strong>not</strong> confirm a seat or charge you. If a
              seat opens, you&apos;ll receive an SMS link with <strong>15 minutes</strong> to book
              and pay.
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Full Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Kasun Perera"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Mobile Number (for SMS link)
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 077 123 4567"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Number of Seats Needed
              </label>
              <select
                value={seatsNeeded}
                onChange={(e) => setSeatsNeeded(Number(e.target.value))}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
              >
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'seat' : 'seats'}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-xl bg-[#0F172A] text-sm font-bold text-[#FDE68A] shadow-sm transition hover:bg-[#1E3A5F] active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? 'Joining queue…' : 'Join Waiting List'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
