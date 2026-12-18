import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Lock,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  getBookingSessionToken,
  invokeEdgeFunction,
  supabase,
} from '../lib/supabase';
import {
  formatColomboDate,
  formatColomboTime,
  formatCountdown,
  formatDuration,
  formatLkr,
} from '../lib/format';
import { BookingStepper } from '../components/BookingStepper';
import { BusLoader } from '../components/BusLoader';
import { SeatMap } from '../components/SeatMap';
import { useAuth } from '../context/AuthContext';
import type {
  BookingDetails,
  PassengerInput,
  RouteStop,
  SeatMapItem,
  TripSearchResult,
} from '../types/booking';

export default function TripBookingPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const sessionToken = useMemo(() => getBookingSessionToken(), []);

  const [trip, setTrip] = useState<TripSearchResult | null>(null);
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [seatMap, setSeatMap] = useState<SeatMapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selection & Passenger State
  const [selectedSeats, setSelectedSeats] = useState<PassengerInput[]>([]);
  const [boardingStop, setBoardingStop] = useState('');
  const [droppingStop, setDroppingStop] = useState('');

  // Hold & Checkout State
  const [activeBookingId, setActiveBookingId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(`ransilu_hold_${tripId}`);
    } catch {
      return null;
    }
  });
  const [holdExpiresAt, setHoldExpiresAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [step, setStep] = useState<'seats' | 'checkout'>('seats');

  // Customer Contact Form
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [submittingHold, setSubmittingHold] = useState(false);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  const isFetchingRef = useRef(false);

  useEffect(() => {
    if (profile) {
      setCustomerName((prev) => prev || profile.full_name || '');
      setCustomerPhone((prev) => prev || profile.phone || '');
      setCustomerEmail((prev) => prev || profile.email || user?.email || '');
    }
  }, [profile, user]);

  const fetchSeatMap = useCallback(async () => {
    if (!tripId || isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const { data, error: mapErr } = await supabase.rpc('get_trip_seat_map', {
        p_trip_id: tripId,
        p_session_token: sessionToken,
      });
      if (!mapErr && data) {
        setSeatMap(data as SeatMapItem[]);
      }
    } finally {
      isFetchingRef.current = false;
    }
  }, [tripId, sessionToken]);

  // Initial load: trip details, stops, seat map, and restore any active hold
  useEffect(() => {
    if (!tripId) return;
    let mounted = true;

    async function load() {
      setLoading(true);
      setError(null);

      // Load trip via search_trips + filter or direct query
      const { data: tripsData, error: tErr } = await supabase.rpc('search_trips', {
        p_origin: null,
        p_destination: null,
        p_date: null,
        p_limit: 50,
        p_offset: 0,
      });

      if (!mounted) return;
      if (tErr) {
        setError(tErr.message);
        setLoading(false);
        return;
      }

      const found = ((tripsData as TripSearchResult[]) || []).find((t) => t.trip_id === tripId);
      if (!found) {
        setError('Trip not found or no longer open for booking.');
        setLoading(false);
        return;
      }
      setTrip(found);

      // Load route stops
      const { data: stopsData } = await supabase
        .from('route_stops')
        .select('*')
        .eq('route_id', found.route_id)
        .order('stop_order');

      if (mounted && stopsData) {
        const list = stopsData as RouteStop[];
        setStops(list);
        const firstBoard = list.find((s) => s.is_boarding)?.stop_name || found.origin;
        const lastDrop = [...list].reverse().find((s) => s.is_dropping)?.stop_name || found.destination;
        setBoardingStop(firstBoard);
        setDroppingStop(lastDrop);
      }

      await fetchSeatMap();

      // Restore active hold if user refreshed the page
      if (activeBookingId) {
        const { data: bk } = await supabase.rpc('get_booking_details', {
          p_booking_id: activeBookingId,
          p_session_token: sessionToken,
        });
        if (mounted && bk) {
          const details = bk as BookingDetails;
          if (details.status === 'confirmed') {
            navigate(`/ticket/${details.id}`, { replace: true });
            return;
          }
          if (
            ['held', 'passenger_pending', 'awaiting_payment'].includes(details.status) &&
            details.hold_expires_at &&
            new Date(details.hold_expires_at).getTime() > Date.now()
          ) {
            setHoldExpiresAt(details.hold_expires_at);
            setSelectedSeats(
              details.seats.map((s) => ({
                seat_number: s.seat_number,
                name: s.passenger_name || '',
                gender: s.passenger_gender || '',
              }))
            );
            setStep('checkout');
          } else {
            sessionStorage.removeItem(`ransilu_hold_${tripId}`);
            setActiveBookingId(null);
          }
        }
      }

      if (mounted) setLoading(false);
    }

    load();
    return () => {
      mounted = false;
    };
  }, [tripId, fetchSeatMap, activeBookingId, sessionToken, navigate]);

  // Realtime subscription + visibility-aware fallback refresh
  useEffect(() => {
    if (!tripId) return;

    const channel = supabase
      .channel(`trip-seats-${tripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'seat_reservations', filter: `trip_id=eq.${tripId}` },
        () => {
          fetchSeatMap();
        }
      )
      .subscribe();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchSeatMap();
      }
    }, 15000);

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        fetchSeatMap();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      supabase.removeChannel(channel);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [tripId, fetchSeatMap]);

  // Countdown timer for active hold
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
        setActiveBookingId(null);
        if (tripId) sessionStorage.removeItem(`ransilu_hold_${tripId}`);
        setStep('seats');
        setError('Your 5-minute seat hold expired. Please select your seats again.');
        fetchSeatMap();
      } else {
        setSecondsLeft(diff);
      }
    };

    updateTimer();
    const t = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(t);
  }, [holdExpiresAt, tripId, fetchSeatMap]);

  const handleToggleSeat = (seatNumber: string) => {
    setError(null);
    setSelectedSeats((prev) => {
      const exists = prev.some((p) => p.seat_number === seatNumber);
      if (exists) {
        return prev.filter((p) => p.seat_number !== seatNumber);
      }
      if (prev.length >= 10) {
        setError('Maximum 10 seats can be booked in a single reservation.');
        return prev;
      }
      return [...prev, { seat_number: seatNumber, name: '', gender: '' }];
    });
  };

  const updatePassenger = (seatNumber: string, patch: Partial<PassengerInput>) => {
    setSelectedSeats((prev) =>
      prev.map((p) => (p.seat_number === seatNumber ? { ...p, ...patch } : p))
    );
  };

  const allGendersAssigned =
    selectedSeats.length > 0 && selectedSeats.every((p) => p.gender === 'male' || p.gender === 'female');

  const handleHoldAndContinue = async () => {
    if (!trip) return;
    if (selectedSeats.length === 0) {
      setError('Please select at least one seat.');
      return;
    }
    if (!allGendersAssigned) {
      setError('Please select Male or Female for every chosen seat.');
      return;
    }

    setError(null);
    setSubmittingHold(true);

    const res = await invokeEdgeFunction<{
      success: boolean;
      hold: { booking_id: string; hold_expires_at: string };
    }>('hold-seats', {
      tripId: trip.trip_id,
      seatNumbers: selectedSeats.map((s) => s.seat_number),
      sessionToken,
      passengers: selectedSeats.map((s) => ({
        seat_number: s.seat_number,
        name: s.name,
        gender: s.gender,
      })),
      boardingStop,
      droppingStop,
    });

    setSubmittingHold(false);

    if (res.error || !res.data?.hold) {
      setError(res.error || 'Could not hold seats.');
      if (res.code === 'SEAT_UNAVAILABLE' && res.conflictSeats?.length) {
        setSelectedSeats((prev) =>
          prev.filter((p) => !res.conflictSeats!.includes(p.seat_number))
        );
      }
      await fetchSeatMap();
      return;
    }

    const { booking_id, hold_expires_at } = res.data.hold;
    setActiveBookingId(booking_id);
    setHoldExpiresAt(hold_expires_at);
    try {
      sessionStorage.setItem(`ransilu_hold_${trip.trip_id}`, booking_id);
    } catch {
      // ignore storage error
    }
    await fetchSeatMap();
    setStep('checkout');
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBookingId || !trip) return;
    if (submittingConfirm) return;

    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (customerPhone.trim().length < 7) {
      setError('Please enter a valid Sri Lankan or international phone number.');
      return;
    }

    setError(null);
    setSubmittingConfirm(true);

    const res = await invokeEdgeFunction<{
      success: boolean;
      booking: { booking_id: string; status: string };
    }>('confirm-booking', {
      bookingId: activeBookingId,
      sessionToken,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      passengers: selectedSeats.map((s) => ({
        seat_number: s.seat_number,
        name: s.name.trim() || customerName.trim(),
        gender: s.gender,
      })),
      paymentMode: 'pay_at_boarding',
    });

    setSubmittingConfirm(false);

    if (res.error || !res.data?.booking) {
      setError(res.error || 'Failed to confirm booking.');
      if (res.code === 'HOLD_EXPIRED') {
        setStep('seats');
        setHoldExpiresAt(null);
        setActiveBookingId(null);
        sessionStorage.removeItem(`ransilu_hold_${trip.trip_id}`);
        await fetchSeatMap();
      }
      return;
    }

    sessionStorage.removeItem(`ransilu_hold_${trip.trip_id}`);
    navigate(`/ticket/${res.data.booking.booking_id}`);
  };

  if (loading) {
    return <BusLoader message="Loading bus seat map…" fullScreen />;
  }

  if (!trip) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14 text-center">
        <p className="text-lg font-semibold text-[#171717]">{error || 'Trip not found'}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-4 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-medium text-white"
        >
          Back to Search
        </button>
      </div>
    );
  }

  const subtotal = trip.price_lkr * selectedSeats.length;
  const serviceFee = trip.service_fee_lkr * selectedSeats.length;
  const total = subtotal + serviceFee;
  const stepperStep = step === 'seats' ? (allGendersAssigned ? 4 : 3) : 6;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 sm:pb-14">
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => (step === 'checkout' ? setStep('seats') : navigate('/'))}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#525252] hover:text-[#171717]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{step === 'checkout' ? 'Modify Seats' : 'Back to Buses'}</span>
        </button>

        {holdExpiresAt && secondsLeft > 0 && (
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              secondsLeft <= 60
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-amber-300 bg-amber-50 text-amber-800'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Seat Hold: {formatCountdown(secondsLeft)}</span>
          </div>
        )}
      </div>

      <BookingStepper currentStep={stepperStep} />

      {/* Trip Header Summary */}
      <div className="mt-3 rounded-2xl border border-[#E5E5E5] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#0F172A] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {trip.bus_type}
              </span>
              <span className="text-xs font-medium text-[#737373]">{trip.bus_name}</span>
            </div>
            <h1 className="mt-1.5 text-lg font-bold text-[#171717] sm:text-xl">
              {trip.origin} → {trip.destination}
            </h1>
            <p className="text-xs text-[#737373]">
              {formatColomboDate(trip.departure_time)} · Departs {formatColomboTime(trip.departure_time)} ·{' '}
              {formatDuration(trip.estimated_duration_mins)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#737373]">Fare per seat</p>
            <p className="text-lg font-bold text-[#171717]">{formatLkr(trip.price_lkr)}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {step === 'seats' ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px] animate-fade-in">
          {/* Left: Interactive Seat Map */}
          <div className="rounded-2xl liquid-glass p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#171717]">Select Your Seats</h2>
                <p className="text-xs text-[#737373]">Tap available seats, then choose Male or Female.</p>
              </div>
              <button
                type="button"
                onClick={() => fetchSeatMap()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] px-2.5 py-1.5 text-xs font-medium text-[#525252] hover:bg-[#F5F5F5]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            <SeatMap
              layout={trip.layout_config}
              seatMap={seatMap}
              selectedSeats={selectedSeats}
              onToggleSeat={handleToggleSeat}
            />
          </div>

          {/* Right: Passenger Assignment & Summary */}
          <div className="space-y-4">
            <div className="rounded-2xl liquid-glass p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[#171717]">
                Selected Seats ({selectedSeats.length})
              </h3>

              {selectedSeats.length === 0 ? (
                <p className="mt-3 text-xs text-[#737373]">
                  No seats selected yet. Tap any light-grey seat on the bus layout.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {selectedSeats.map((pax) => {
                    const isFemale = pax.gender === 'female';
                    const isMale = pax.gender === 'male';
                    return (
                      <div
                        key={pax.seat_number}
                        className={`rounded-xl border p-3 transition-colors ${
                          isFemale
                            ? 'border-[#F9A8D4] bg-[#FDF2F8]'
                            : isMale
                              ? 'border-[#93C5FD] bg-[#EFF6FF]'
                              : 'border-[#E5E5E5] bg-[#FAFAFA]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-7 min-w-[32px] items-center justify-center rounded-lg bg-[#0F172A] px-2 text-xs font-bold text-white">
                              #{pax.seat_number}
                            </span>
                            <span className="text-xs font-semibold text-[#171717]">
                              {isFemale ? 'Female Passenger ♀' : isMale ? 'Male Passenger ♂' : 'Choose Gender'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleSeat(pax.seat_number)}
                            className="text-xs font-medium text-[#737373] hover:text-red-600"
                          >
                            Remove
                          </button>
                        </div>

                        {/* Male / Female Selector */}
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => updatePassenger(pax.seat_number, { gender: 'male' })}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all ${
                              isMale
                                ? 'border-[#2563EB] bg-[#DBEAFE] text-[#1E40AF]'
                                : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#2563EB]'
                            }`}
                          >
                            <span>♂</span>
                            <span>Male</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePassenger(pax.seat_number, { gender: 'female' })}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all ${
                              isFemale
                                ? 'border-[#DB2777] bg-[#FCE7F3] text-[#9D174D]'
                                : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#DB2777]'
                            }`}
                          >
                            <span>♀</span>
                            <span>Female</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          placeholder="Passenger full name (optional here)"
                          value={pax.name}
                          onChange={(e) => updatePassenger(pax.seat_number, { name: e.target.value })}
                          className="mt-2 h-9 w-full rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs text-[#171717] placeholder:text-[#A3A3A3] focus:border-[#0F172A] focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Boarding & Dropping Stops */}
              {stops.length > 0 && (
                <div className="mt-4 space-y-2.5 border-t border-[#E5E5E5] pt-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#525252]">Boarding Point</label>
                    <select
                      value={boardingStop}
                      onChange={(e) => setBoardingStop(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#171717]"
                    >
                      {stops.filter((s) => s.is_boarding).map((s) => (
                        <option key={s.id} value={s.stop_name}>
                          {s.stop_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#525252]">Dropping Point</label>
                    <select
                      value={droppingStop}
                      onChange={(e) => setDroppingStop(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#171717]"
                    >
                      {stops.filter((s) => s.is_dropping).map((s) => (
                        <option key={s.id} value={s.stop_name}>
                          {s.stop_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Fare Summary */}
              <div className="mt-4 space-y-1.5 border-t border-[#E5E5E5] pt-4 text-xs">
                <div className="flex justify-between text-[#525252]">
                  <span>Base Fare ({selectedSeats.length} × {formatLkr(trip.price_lkr)})</span>
                  <span>{formatLkr(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#525252]">
                  <span>Service Fee</span>
                  <span>{formatLkr(serviceFee)}</span>
                </div>
                <div className="flex justify-between pt-1.5 text-sm font-bold text-[#171717]">
                  <span>Total</span>
                  <span>{formatLkr(total)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submittingHold || selectedSeats.length === 0 || !allGendersAssigned}
                onClick={handleHoldAndContinue}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2c3e50] text-sm font-semibold text-[#ecf0f1] shadow-xs hover:bg-[#34495e] disabled:cursor-not-allowed disabled:opacity-50 transition-all"
              >
                <Lock className="h-4 w-4" />
                <span>{submittingHold ? 'Locking Seats…' : 'Hold Seats & Continue'}</span>
              </button>
              {selectedSeats.length > 0 && !allGendersAssigned && (
                <p className="mt-2 text-center text-[11px] font-medium text-amber-700">
                  Please assign Male or Female for all selected seats to continue.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Step 5-6: Contact Details & Final Confirmation */
        <form
          onSubmit={handleConfirmBooking}
          className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px] animate-fade-in"
        >
          <div className="space-y-4 rounded-2xl border border-[#E5E5E5] bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <User className="h-5 w-5 text-[#0F172A]" />
              <h2 className="text-base font-bold text-[#171717]">Contact & Passenger Details</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#525252]">
                  Primary Passenger / Contact Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Kasun Perera"
                  className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm text-[#171717] focus:border-[#0F172A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#525252]">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="e.g. 077 123 4567"
                  className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm text-[#171717] focus:border-[#0F172A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#525252]">
                  Email Address (for e-ticket)
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm text-[#171717] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-[#E5E5E5] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
                Payment Method
              </h3>
              <div className="mt-2.5 rounded-xl border border-[#0F172A] bg-[#FAFAFA] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#171717]">
                    Pay at Boarding / Counter Verification
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    Active
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#737373]">
                  Your seats are confirmed immediately in our system. Present your booking reference to the conductor before departure.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E5E5] bg-white p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-[#171717]">Booking Review</h3>
            <div className="space-y-2 text-xs">
              {selectedSeats.map((s) => (
                <div key={s.seat_number} className="flex items-center justify-between">
                  <span className="font-medium text-[#525252]">
                    Seat #{s.seat_number} ({s.gender === 'female' ? 'Female ♀' : 'Male ♂'})
                  </span>
                  <span className="font-semibold text-[#171717]">{formatLkr(trip.price_lkr)}</span>
                </div>
              ))}
              <div className="flex justify-between text-[#525252] pt-2 border-t border-[#E5E5E5]">
                <span>Service Fee</span>
                <span>{formatLkr(serviceFee)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#171717] pt-1">
                <span>Total Payable</span>
                <span>{formatLkr(total)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingConfirm}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2c3e50] text-sm font-semibold text-[#ecf0f1] shadow-xs hover:bg-[#34495e] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{submittingConfirm ? 'Confirming…' : 'Confirm Reservation'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Sticky Mobile Seat Summary Bar */}
      {step === 'seats' && selectedSeats.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 liquid-glass px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden no-print">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#34495e] truncate">
                {selectedSeats.length} {selectedSeats.length === 1 ? 'seat' : 'seats'} selected
              </p>
              <p className="text-base font-bold text-[#2c3e50]">{formatLkr(total)}</p>
            </div>
            <button
              type="button"
              disabled={submittingHold || !allGendersAssigned}
              onClick={handleHoldAndContinue}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#2c3e50] px-5 text-sm font-semibold text-[#ecf0f1] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{submittingHold ? 'Locking…' : allGendersAssigned ? 'Continue' : 'Pick Gender'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
