import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Smartphone, Ticket } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import {
  OTP_RESEND_COOLDOWN_SECONDS,
  isValidPhone,
  normalizePhone,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '../lib/otp';
import { BusLoader } from '../components/BusLoader';

interface CustomerBookingRow {
  id: string;
  booking_ref: string;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trips: {
    departure_time: string;
    routes: { origin: string; destination: string };
    buses: { name: string; bus_type: string };
  };
}

interface PhoneBookingRow {
  id: string;
  booking_ref: string;
  status: string;
  boarding_stop: string;
  dropping_stop: string;
  total_amount_lkr: number;
  created_at: string;
  departure_time: string;
  origin: string;
  destination: string;
  bus_name: string;
  bus_type: string;
  seats: string;
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === 'confirmed'
      ? 'bg-emerald-100 text-emerald-800'
      : status === 'cancelled' || status === 'expired'
        ? 'bg-red-100 text-red-700'
        : 'bg-amber-100 text-amber-800';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
      {status.replace('_', ' ')}
    </span>
  );
}

export default function MyBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [bookings, setBookings] = useState<CustomerBookingRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Phone + OTP lookup state (reuses modular src/lib/otp.ts)
  const [phoneInput, setPhoneInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);
  const [phoneBookings, setPhoneBookings] = useState<PhoneBookingRow[]>([]);
  const [phoneLoading, setPhoneLoading] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    supabase
      .from('bookings')
      .select(`
        id, booking_ref, status, total_amount_lkr, created_at,
        trips (
          departure_time,
          routes ( origin, destination ),
          buses ( name, bus_type )
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        setBookings((data as unknown as CustomerBookingRow[]) || []);
        setLoading(false);
      });
  }, [user, authLoading]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCooldown]);

  const handleSendOtp = async () => {
    setOtpError(null);
    setOtpSending(true);
    const res = await sendPhoneOtp(phoneInput);
    setOtpSending(false);
    if (!res.ok) {
      setOtpError(res.error || 'Could not send OTP.');
      return;
    }
    setOtpSent(true);
    setOtpCode('');
    setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    setOtpPreviewCode(res.isPreview && res.previewCode ? res.previewCode : null);
  };

  const handleVerifyAndLookup = async () => {
    setOtpError(null);
    setOtpVerifying(true);
    const res = await verifyPhoneOtp(phoneInput, otpCode);
    setOtpVerifying(false);
    if (!res.ok) {
      setOtpError(res.error || 'Invalid OTP code.');
      return;
    }

    const normalized = normalizePhone(phoneInput);
    setVerifiedPhone(normalized);
    setOtpSent(false);
    setOtpPreviewCode(null);
    setPhoneLoading(true);
    const { data, error } = await supabase.rpc('lookup_bookings_by_phone', {
      p_phone: normalized,
    });
    setPhoneLoading(false);
    if (error) {
      setOtpError(error.message);
      setPhoneBookings([]);
    } else {
      setPhoneBookings((data as PhoneBookingRow[]) || []);
    }
  };

  const resetPhoneLookup = () => {
    setVerifiedPhone(null);
    setPhoneBookings([]);
    setOtpSent(false);
    setOtpCode('');
    setOtpError(null);
    setOtpPreviewCode(null);
  };

  if (authLoading || loading) {
    return <BusLoader message="Loading your bookings…" fullScreen />;
  }

  const phoneLookupCard = (
    <div className="rounded-2xl border border-[#BFDBF7] bg-white p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#022B3A] text-[#BFDBF7]">
          <Smartphone className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-bold text-[#022B3A]">Find Bookings by Phone Number</h2>
          <p className="text-xs text-[#1F7A8C]">
            Enter the mobile number used during booking and verify with a 6-digit OTP.
          </p>
        </div>
      </div>

      {!verifiedPhone ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                setOtpError(null);
              }}
              placeholder="e.g. 077 123 4567"
              className="h-11 min-w-0 flex-1 rounded-xl border border-[#BFDBF7] bg-[#F8FAFC] px-3.5 text-sm font-medium text-[#022B3A] focus:border-[#1F7A8C] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              disabled={otpSending || otpCooldown > 0 || !isValidPhone(phoneInput)}
              onClick={handleSendOtp}
              className="h-11 shrink-0 rounded-xl bg-[#022B3A] px-4 text-xs font-bold text-white transition hover:bg-[#1F7A8C] disabled:opacity-45"
            >
              {otpSending
                ? 'Sending…'
                : otpCooldown > 0
                  ? `Resend (${otpCooldown}s)`
                  : otpSent
                    ? 'Resend OTP'
                    : 'Send OTP'}
            </button>
          </div>

          {otpSent && (
            <div className="rounded-xl border border-[#BFDBF7] bg-[#E1E5F2]/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#022B3A]">Enter 6-digit OTP code</span>
                {otpPreviewCode && (
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                    Preview OTP: {otpPreviewCode}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setOtpError(null);
                  }}
                  placeholder="••••••"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[#BFDBF7] bg-white px-3 text-center font-mono text-base font-extrabold tracking-[0.35em] text-[#022B3A] focus:border-[#1F7A8C] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={otpVerifying || otpCode.length !== 6}
                  onClick={handleVerifyAndLookup}
                  className="h-10 shrink-0 rounded-xl bg-[#1F7A8C] px-4 text-xs font-bold text-white hover:bg-[#022B3A] disabled:opacity-45"
                >
                  {otpVerifying ? 'Checking…' : 'Verify & View'}
                </button>
              </div>
              {otpPreviewCode && (
                <p className="text-[10px] text-[#64748B]">
                  SMS gateway not connected yet — use the preview OTP above to test.
                </p>
              )}
            </div>
          )}

          {otpError && <p className="text-xs font-semibold text-red-600">{otpError}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Verified: {verifiedPhone}
            </span>
            <button
              type="button"
              onClick={resetPhoneLookup}
              className="font-bold text-[#022B3A] hover:underline"
            >
              Change number
            </button>
          </div>

          {phoneLoading ? (
            <p className="py-4 text-center text-xs font-semibold text-[#1F7A8C]">Searching bookings…</p>
          ) : phoneBookings.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              No bookings found for <strong>{verifiedPhone}</strong>.
            </p>
          ) : (
            <div className="space-y-2.5">
              {phoneBookings.map((b) => (
                <Link
                  key={b.id}
                  to={`/ticket/${b.id}`}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-[#BFDBF7] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center hover:border-[#1F7A8C] transition"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#022B3A]">{b.booking_ref}</span>
                      <StatusPill status={b.status} />
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#022B3A]">
                      {b.origin} → {b.destination}
                    </p>
                    <p className="text-xs text-slate-500">
                      {b.departure_time
                        ? `${formatColomboDate(b.departure_time)} · ${formatColomboTime(b.departure_time)}`
                        : ''}
                      {b.seats ? ` · Seats: ${b.seats}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:flex-col sm:items-end">
                    <span className="text-sm font-extrabold text-[#022B3A]">{formatLkr(b.total_amount_lkr)}</span>
                    <span className="text-xs font-semibold text-[#1F7A8C]">View Ticket →</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 space-y-6 animate-fade-in">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#BFDBF7]/60 text-[#022B3A]">
            <Ticket className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-[#022B3A]">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Check your bookings with a mobile number OTP or sign in to your account.
          </p>
        </div>

        {phoneLookupCard}

        <div className="rounded-2xl border border-[#E5E5E5] bg-white p-5 text-center">
          <p className="text-sm font-bold text-[#022B3A]">Have an account?</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Sign in with Email or Google to see all your bookings automatically.
          </p>
          <Link
            to="/auth"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#022B3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1F7A8C]"
          >
            <span>Sign In / Register</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#171717]">My Bookings</h1>
        <p className="mt-1 text-sm text-[#737373]">Your verified Ransilu Express reservations.</p>
      </div>

      {bookings.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E5E5] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#171717]">No account bookings yet</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
          >
            Search Buses
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <Link
              key={b.id}
              to={`/ticket/${b.id}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-white p-4 sm:flex-row sm:items-center hover:border-[#0F172A] transition-colors"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0F172A]">{b.booking_ref}</span>
                  <StatusPill status={b.status} />
                </div>
                <p className="mt-1 text-sm font-bold text-[#171717]">
                  {b.trips?.routes?.origin} → {b.trips?.routes?.destination}
                </p>
                <p className="text-xs text-[#737373]">
                  {b.trips?.departure_time
                    ? `${formatColomboDate(b.trips.departure_time)} · ${formatColomboTime(b.trips.departure_time)}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center justify-between sm:flex-col sm:items-end">
                <span className="text-base font-bold text-[#171717]">{formatLkr(b.total_amount_lkr)}</span>
                <span className="text-xs font-semibold text-[#0F172A]">View Ticket →</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {phoneLookupCard}
    </div>
  );
}
