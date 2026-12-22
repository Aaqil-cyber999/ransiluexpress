import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, ShieldCheck, Smartphone, User } from 'lucide-react';
import { getBookingSessionToken, invokeEdgeFunction, supabase } from '../lib/supabase';
import {
  OTP_RESEND_COOLDOWN_SECONDS,
  isValidPhone,
  normalizePhone,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '../lib/otp';
import { formatColomboDate, formatColomboTime, formatCountdown, formatLkr } from '../lib/format';
import { BookingStepper } from '../components/BookingStepper';
import { BusLoader } from '../components/BusLoader';
import { OtpModal } from '../components/OtpModal';
import { useAuth } from '../context/AuthContext';
import type { BookingDetails, RouteStop } from '../types/booking';

const ACTIVE_STATUSES = ['held', 'passenger_pending', 'awaiting_payment'];

export default function CheckoutPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const sessionToken = useMemo(() => getBookingSessionToken(), []);

  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [holdExpiresAt, setHoldExpiresAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [boardingStop, setBoardingStop] = useState('');
  const [droppingStop, setDroppingStop] = useState('');
  const [savingStops, setSavingStops] = useState(false);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  // Mobile OTP verification state (modular — ready for SMS gateway later)
  const [otpSent, setOtpSent] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpVerifiedAnim, setOtpVerifiedAnim] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpVerifiedPhone, setOtpVerifiedPhone] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);

  const seatQuery = useMemo(() => {
    const p = new URLSearchParams();
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const date = searchParams.get('date');
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (date) p.set('date', date);
    const qs = p.toString();
    return qs ? `?${qs}` : '';
  }, [searchParams]);

  useEffect(() => {
    if (!bookingId) return;
    let mounted = true;

    async function load() {
      setLoading(true);
      const { data, error: rpcErr } = await supabase.rpc('get_booking_details', {
        p_booking_id: bookingId,
        p_session_token: sessionToken,
      });
      if (!mounted) return;
      setLoading(false);
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      if (!data) {
        setError('Booking not found.');
        return;
      }
      const details = data as BookingDetails;
      if (details.status === 'confirmed') {
        navigate(`/ticket/${details.id}`, { replace: true });
        return;
      }
      setBooking(details);
      if (!ACTIVE_STATUSES.includes(details.status)) {
        setExpired(true);
        setError(
          details.status === 'cancelled'
            ? 'This seat hold was replaced or cancelled. Please choose your seats again.'
            : 'Your seat hold has expired. Please choose your seats again.'
        );
        return;
      }
      if (
        !details.hold_expires_at ||
        new Date(details.hold_expires_at).getTime() <= Date.now()
      ) {
        setExpired(true);
        setError('Your seat hold has expired. Please choose your seats again.');
        return;
      }
      setHoldExpiresAt(details.hold_expires_at);
      // Restore unsaved typed fields from sessionStorage on reload
      let draft: { name?: string; phone?: string; email?: string; boarding?: string; dropping?: string } = {};
      try {
        const raw = sessionStorage.getItem(`ransilu_checkout_draft_${details.id}`);
        if (raw) draft = JSON.parse(raw);
      } catch {
        // ignore storage errors
      }
      setCustomerName(draft.name || details.customer_name || '');
      setCustomerPhone(draft.phone || details.customer_phone || '');
      setCustomerEmail(draft.email || details.customer_email || '');
      setBoardingStop(draft.boarding || details.boarding_stop || '');
      setDroppingStop(draft.dropping || details.dropping_stop || '');

      // Load selectable boarding/dropping stops for this trip's route
      const { data: tripRow } = await supabase
        .from('trips')
        .select('route_id')
        .eq('id', details.trip_id)
        .maybeSingle();

      if (mounted && tripRow?.route_id) {
        const { data: stopRows } = await supabase
          .from('route_stops')
          .select('*')
          .eq('route_id', tripRow.route_id)
          .order('stop_order', { ascending: true });
        if (mounted && stopRows) {
          setStops(stopRows as RouteStop[]);
        }
      }
    }

    load();
    return () => {
      mounted = false;
    };
  }, [bookingId, sessionToken, navigate]);

  useEffect(() => {
    if (!profile && !user) return;
    setCustomerName((prev) => prev || profile?.full_name || '');
    setCustomerPhone((prev) => prev || profile?.phone || '');
    setCustomerEmail((prev) => prev || profile?.email || user?.email || '');
  }, [profile, user]);

  useEffect(() => {
    if (!holdExpiresAt) {
      setSecondsLeft(0);
      return;
    }
    const updateTimer = () => {
      const diff = Math.floor((new Date(holdExpiresAt).getTime() - Date.now()) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        setHoldExpiresAt(null);
        setExpired(true);
        setError('Your seat hold expired. Please select your seats again.');
      } else {
        setSecondsLeft(diff);
      }
    };
    updateTimer();
    const t = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(t);
  }, [holdExpiresAt]);

  const handleStopChange = async (nextBoarding: string, nextDropping: string) => {
    setBoardingStop(nextBoarding);
    setDroppingStop(nextDropping);
    if (!booking) return;
    setSavingStops(true);
    const { error: stopErr } = await supabase.rpc('update_booking_stops', {
      p_booking_id: booking.id,
      p_session_token: sessionToken,
      p_boarding_stop: nextBoarding,
      p_dropping_stop: nextDropping,
    });
    setSavingStops(false);
    if (stopErr) {
      setError(stopErr.message);
    } else {
      setBooking((prev) =>
        prev ? { ...prev, boarding_stop: nextBoarding, dropping_stop: nextDropping } : prev
      );
    }
  };

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCooldown]);

  const normalizedPhone = normalizePhone(customerPhone);
  const isPhoneVerified = Boolean(otpVerifiedPhone && otpVerifiedPhone === normalizedPhone);

  const handlePhoneChange = (nextVal: string) => {
    setCustomerPhone(nextVal);
    setOtpError(null);
    if (otpVerifiedPhone && normalizePhone(nextVal) !== otpVerifiedPhone) {
      setOtpVerifiedPhone(null);
      setOtpSent(false);
      setOtpCode('');
      setOtpPreviewCode(null);
    }
  };

  const handleSendOtp = async () => {
    setOtpError(null);
    setOtpSending(true);
    const res = await sendPhoneOtp(customerPhone);
    setOtpSending(false);
    if (!res.ok) {
      setOtpError(res.error || 'Could not send OTP.');
      return;
    }
    setOtpSent(true);
    setOtpModalOpen(true);
    setOtpCode('');
    setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    setOtpPreviewCode(res.isPreview && res.previewCode ? res.previewCode : null);
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const codeToCheck = (codeOverride ?? otpCode).trim();
    if (codeToCheck.length !== 6) return;
    setOtpError(null);
    setOtpVerifying(true);
    const res = await verifyPhoneOtp(customerPhone, codeToCheck);
    setOtpVerifying(false);
    if (!res.ok) {
      setOtpError(res.error || 'Invalid OTP code.');
      return;
    }
    setOtpVerifiedPhone(normalizedPhone);
    setOtpSent(false);
    setOtpVerifiedAnim(true);
    setOtpPreviewCode(null);
    setError(null);
    window.setTimeout(() => {
      setOtpModalOpen(false);
      setOtpVerifiedAnim(false);
    }, 1900);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking || submittingConfirm || !holdExpiresAt) return;

    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!isValidPhone(customerPhone)) {
      setError('Please enter a valid Sri Lankan or international phone number.');
      return;
    }
    if (!isPhoneVerified) {
      setError('Please verify your mobile number with the OTP code before continuing.');
      setOtpError('Verification required to proceed.');
      return;
    }

    setError(null);
    setSubmittingConfirm(true);

    const res = await invokeEdgeFunction<{
      success: boolean;
      booking: { booking_id: string; status: string };
    }>('confirm-booking', {
      bookingId: booking.id,
      sessionToken,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      passengers: booking.seats.map((s) => ({
        seat_number: s.seat_number,
        name: (s.passenger_name || '').trim() || customerName.trim(),
        gender: s.passenger_gender || '',
      })),
      paymentMode: 'online_pending',
    });

    setSubmittingConfirm(false);

    if (res.error || !res.data?.booking) {
      setError(res.error || 'Failed to confirm booking.');
      if (res.code === 'HOLD_EXPIRED') {
        setHoldExpiresAt(null);
        setExpired(true);
      }
      return;
    }

    try {
      sessionStorage.removeItem(`ransilu_hold_${booking.trip_id}`);
      sessionStorage.removeItem(`ransilu_checkout_draft_${booking.id}`);
    } catch {
      // ignore storage error
    }
    navigate(`/ticket/${res.data.booking.booking_id}`);
  };

  useEffect(() => {
    if (!bookingId || !booking || loading || expired) return;
    try {
      sessionStorage.setItem(
        `ransilu_checkout_draft_${bookingId}`,
        JSON.stringify({
          name: customerName,
          phone: customerPhone,
          email: customerEmail,
          boarding: boardingStop,
          dropping: droppingStop,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [bookingId, booking, expired, customerName, customerPhone, customerEmail, boardingStop, droppingStop]);

  if (loading) {
    return <BusLoader message="Loading your seat hold…" fullScreen />;
  }

  if (!booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <p className="text-base font-semibold text-[#171717]">{error || 'Unable to load seat hold'}</p>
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

  const seatsLink = `/trips/${booking.trip_id}${seatQuery}`;
  const subtotal = booking.subtotal_lkr;
  const serviceFee = booking.service_fee_lkr;
  const total = booking.total_amount_lkr;

  if (expired) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="rounded-3xl liquid-glass p-6 space-y-3">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="font-display text-lg font-extrabold text-[#2c3e50]">Seat Hold Expired</h1>
          <p className="text-xs font-medium text-[#34495e]">
            {error || 'Your seat hold has expired. Please select your seats again.'}
          </p>
          <Link
            to={seatsLink}
            className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#2c3e50] px-5 py-2.5 text-xs font-bold text-[#ecf0f1] transition hover:bg-[#34495e] active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Choose Seats Again
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-[calc(100vh-5rem)]">
      <div className="mx-auto max-w-6xl px-4 py-5 pb-16 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            to={seatsLink}
            className="inline-flex items-center gap-1.5 rounded-full liquid-glass px-3.5 py-1.5 text-xs font-bold text-[#2c3e50] transition-all hover:bg-white/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Modify Seats</span>
          </Link>

          {holdExpiresAt && secondsLeft > 0 && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold backdrop-blur-md ${
                secondsLeft <= 60
                  ? 'border-red-300 bg-red-50/90 text-red-700'
                  : 'border-amber-300 bg-amber-50/90 text-amber-800'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Seat Hold: {formatCountdown(secondsLeft)}</span>
            </div>
          )}
        </div>

        <BookingStepper currentStep={6} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2c3e50]/10 bg-white/70 px-4 py-3 backdrop-blur-md shadow-sm sm:px-5">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#34495e]">
              Booking Ref {booking.booking_ref}
            </p>
            <p className="mt-0.5 text-base font-extrabold text-[#2c3e50] sm:text-lg">
              {booking.trip.origin} → {booking.trip.destination}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-[#34495e]/85">
              {formatColomboDate(booking.trip.departure_time)} · Departs{' '}
              {formatColomboTime(booking.trip.departure_time)} · {booking.trip.bus_name} (
              {booking.trip.bus_type}) · {booking.trip.registration_number}
            </p>
          </div>
          <div className="rounded-xl bg-[#2c3e50] px-4 py-2 text-right text-[#ecf0f1]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#bdc3c7]">
              Total Payable
            </p>
            <p className="font-display text-lg font-extrabold text-[#FDE68A]">{formatLkr(total)}</p>
          </div>
        </div>

        {(stops.length > 0 || booking.boarding_stop || booking.dropping_stop) && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/75 bg-white/65 px-4 py-2.5 backdrop-blur-md">
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="checkout-boarding-stop"
                  className="text-[10px] font-bold uppercase tracking-wider text-[#34495e]"
                >
                  Boarding Point
                </label>
                {savingStops && (
                  <span className="text-[10px] font-medium text-[#64748b]">Saving…</span>
                )}
              </div>
              {stops.some((s) => s.is_boarding) ? (
                <select
                  id="checkout-boarding-stop"
                  value={boardingStop}
                  onChange={(e) => handleStopChange(e.target.value, droppingStop)}
                  className="h-9 w-full rounded-lg border border-[#cbd5e1]/80 bg-white/90 px-2.5 text-xs font-bold text-[#2c3e50] focus:border-[#2c3e50] focus:outline-none"
                >
                  {boardingStop &&
                    !stops.some((s) => s.is_boarding && s.stop_name === boardingStop) && (
                      <option value={boardingStop}>{boardingStop}</option>
                    )}
                  {stops
                    .filter((s) => s.is_boarding)
                    .map((s) => (
                      <option key={s.id} value={s.stop_name}>
                        {s.stop_name}
                      </option>
                    ))}
                </select>
              ) : (
                <p className="text-xs font-bold text-[#2c3e50]">{boardingStop || '—'}</p>
              )}
            </div>

            <div className="rounded-xl border border-white/75 bg-white/65 px-4 py-2.5 backdrop-blur-md">
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="checkout-dropping-stop"
                  className="text-[10px] font-bold uppercase tracking-wider text-[#34495e]"
                >
                  Dropping Point
                </label>
                {savingStops && (
                  <span className="text-[10px] font-medium text-[#64748b]">Saving…</span>
                )}
              </div>
              {stops.some((s) => s.is_dropping) ? (
                <select
                  id="checkout-dropping-stop"
                  value={droppingStop}
                  onChange={(e) => handleStopChange(boardingStop, e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#cbd5e1]/80 bg-white/90 px-2.5 text-xs font-bold text-[#2c3e50] focus:border-[#2c3e50] focus:outline-none"
                >
                  {droppingStop &&
                    !stops.some((s) => s.is_dropping && s.stop_name === droppingStop) && (
                      <option value={droppingStop}>{droppingStop}</option>
                    )}
                  {stops
                    .filter((s) => s.is_dropping)
                    .map((s) => (
                      <option key={s.id} value={s.stop_name}>
                        {s.stop_name}
                      </option>
                    ))}
                </select>
              ) : (
                <p className="text-xs font-bold text-[#2c3e50]">{droppingStop || '—'}</p>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Unified Single Liquid Glass Checkout Sheet */}
        <form
          onSubmit={handleConfirmBooking}
          className="mt-5 overflow-hidden rounded-3xl liquid-glass shadow-[0_24px_60px_rgba(44,62,80,0.16)] animate-fade-in"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr]">
            {/* Left: Contact Details + Payment Method */}
            <div className="p-5 sm:p-8 space-y-6">
              <div>
                <div className="flex items-center gap-2">
                  <User className="h-5 w-5 text-[#2c3e50]" />
                  <h2 className="font-display text-xl font-extrabold text-[#2c3e50]">
                    Complete Your Booking
                  </h2>
                </div>
                <p className="mt-0.5 text-xs font-medium text-[#34495e]">
                  {booking.trip.origin} → {booking.trip.destination} ·{' '}
                  {formatColomboDate(booking.trip.departure_time)} ·{' '}
                  {formatColomboTime(booking.trip.departure_time)}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-bold text-[#34495e]">
                    Primary Passenger / Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Kasun Perera"
                    className="h-11 w-full rounded-xl border border-white/80 bg-white/65 backdrop-blur-md px-3.5 text-sm font-medium text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-xs font-bold text-[#34495e]">
                      Mobile Number (OTP Verification Required) *
                    </label>
                    {isPhoneVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      placeholder="e.g. 077 123 4567"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-white/80 bg-white/65 backdrop-blur-md px-3.5 text-sm font-medium text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                    />
                    {!isPhoneVerified && (
                      <button
                        type="button"
                        disabled={otpSending || otpCooldown > 0 || !isValidPhone(customerPhone)}
                        onClick={handleSendOtp}
                        className="h-11 shrink-0 rounded-xl bg-[#2c3e50] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#34495e] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {otpSending
                          ? 'Sending…'
                          : otpCooldown > 0
                          ? `Resend (${otpCooldown}s)`
                          : otpSent
                          ? 'Resend OTP'
                          : 'Send OTP'}
                      </button>
                    )}
                  </div>

                  {otpSent && !isPhoneVerified && (
                    <button
                      type="button"
                      onClick={() => setOtpModalOpen(true)}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#1e3a5f] hover:underline"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Enter 6-digit OTP code →
                    </button>
                  )}

                  <OtpModal
                    open={otpModalOpen && (!isPhoneVerified || otpVerifiedAnim)}
                    phone={customerPhone}
                    code={otpCode}
                    onChangeCode={(next) => {
                      setOtpCode(next);
                      setOtpError(null);
                    }}
                    onVerify={handleVerifyOtp}
                    onResend={handleSendOtp}
                    onClose={() => {
                      setOtpModalOpen(false);
                      setOtpVerifiedAnim(false);
                    }}
                    verifying={otpVerifying}
                    verified={otpVerifiedAnim}
                    sending={otpSending}
                    cooldown={otpCooldown}
                    error={otpError}
                    previewCode={otpPreviewCode}
                    submitLabel="Verify Mobile"
                  />

                  {otpError && !isPhoneVerified && (
                    <p className="mt-1.5 text-[11px] font-semibold text-red-600">{otpError}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-bold text-[#34495e]">
                    Email Address (for e-ticket)
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-11 w-full rounded-xl border border-white/80 bg-white/65 backdrop-blur-md px-3.5 text-sm font-medium text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div className="border-t border-[#bdc3c7]/60 pt-5 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#34495e]">
                  Payment Method
                </h3>
                <div className="rounded-2xl border border-[#2c3e50] bg-[#2c3e50] p-3.5 text-left text-[#ecf0f1] shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">Online Payment</span>
                    <span className="rounded-full bg-[#FDE68A]/20 px-2 py-0.5 text-[10px] font-bold text-[#FDE68A]">
                      Gateway Ready
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#bdc3c7]">
                    Card / Bank transfer verified via payment webhook.
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Integrated Dark Slate Summary Column */}
            <div className="flex flex-col justify-between bg-gradient-to-b from-[#2c3e50] to-[#34495e] p-5 sm:p-8 text-[#ecf0f1]">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/15 pb-3">
                  <h3 className="font-display text-base font-bold text-white">Fare Summary</h3>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FDE68A]">
                    {booking.trip.bus_type}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  {booking.seats.map((s) => (
                    <div key={s.seat_number} className="flex items-center justify-between">
                      <span className="font-medium text-[#ecf0f1]">
                        Seat #{s.seat_number} ({s.passenger_gender === 'female' ? 'Female ♀' : 'Male ♂'})
                      </span>
                      <span className="font-bold text-white">{formatLkr(s.price_lkr)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-[#bdc3c7] pt-3 border-t border-white/15">
                    <span>Subtotal</span>
                    <span>{formatLkr(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#bdc3c7]">
                    <span>Bank &amp; Service Fee</span>
                    <span>{formatLkr(serviceFee)}</span>
                  </div>
                  <div className="flex justify-between text-lg font-extrabold text-[#FDE68A] pt-2">
                    <span>Total Payable</span>
                    <span>{formatLkr(total)}</span>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingConfirm || !holdExpiresAt || secondsLeft <= 0}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ecf0f1] text-sm font-extrabold text-[#2c3e50] shadow-md hover:bg-white disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{submittingConfirm ? 'Processing…' : 'Proceed to Payment'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
