import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BusFront,
  CalendarDays,
  Clock,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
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

function TripDetail({
  icon,
  label,
  value,
  sub,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-md">
      <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-sky-200/90">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-bold text-white" title={value}>
        {value}
      </p>
      {sub && (
        <p className="truncate text-[10px] font-medium text-slate-300" title={sub}>
          {sub}
        </p>
      )}
    </div>
  );
}

export default function TripBookingPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const sessionToken = useMemo(() => getBookingSessionToken(), []);

  const [trip, setTrip] = useState<TripSearchResult | null>(null);
  const [busReg, setBusReg] = useState<string>('');
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [seatMap, setSeatMap] = useState<SeatMapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selection & Passenger State
  const [selectedSeats, setSelectedSeats] = useState<PassengerInput[]>([]);
  const [genderModalSeat, setGenderModalSeat] = useState<string | null>(null);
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
  const [paymentMethod, setPaymentMethod] = useState<'pay_at_boarding' | 'online_pending'>('pay_at_boarding');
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
      setBusReg('');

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

      const { data: busData } = await supabase
        .from('buses')
        .select('registration_number')
        .eq('id', found.bus_id)
        .maybeSingle();
      if (mounted && busData) {
        setBusReg((busData as { registration_number: string }).registration_number || '');
      }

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
    const exists = selectedSeats.some((p) => p.seat_number === seatNumber);
    if (exists) {
      setSelectedSeats((prev) => prev.filter((p) => p.seat_number !== seatNumber));
      return;
    }
    if (selectedSeats.length >= 10) {
      setError('Maximum 10 seats can be booked in a single reservation.');
      return;
    }
    setSelectedSeats((prev) => [...prev, { seat_number: seatNumber, name: '', gender: '' }]);
    setGenderModalSeat(seatNumber);
  };

  const handleAssignGenderFromModal = (seatNumber: string, gender: 'male' | 'female') => {
    setSelectedSeats((prev) =>
      prev.map((p) => (p.seat_number === seatNumber ? { ...p, gender } : p))
    );
    setGenderModalSeat(null);
  };

  const handleCancelGenderModal = () => {
    if (genderModalSeat) {
      setSelectedSeats((prev) =>
        prev.filter((p) => !(p.seat_number === genderModalSeat && !p.gender))
      );
    }
    setGenderModalSeat(null);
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
      paymentMode: paymentMethod,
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
    <div className="relative min-h-[calc(100vh-5rem)]">
      {/* Subtle blurred coach backdrop for immersive depth */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <img
          src={trip.bus_image_url || `${import.meta.env.BASE_URL}images/hero-bus.jpg`}
          alt=""
          aria-hidden="true"
          className="h-full w-full object-cover opacity-20 blur-2xl scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#eef4fa]/80 via-[#e6eef6]/75 to-[#f4f8fc]/92" />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-5 pb-32 sm:px-6 sm:pb-16">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => (step === 'checkout' ? setStep('seats') : navigate('/'))}
          className="inline-flex items-center gap-1.5 rounded-full liquid-glass px-3.5 py-1.5 text-xs font-bold text-[#2c3e50] hover:bg-white/60 transition-all"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{step === 'checkout' ? 'Modify Seats' : 'Back to Buses'}</span>
        </button>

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

      <BookingStepper currentStep={stepperStep} />

      {/* Trip Header Summary — shown only on Seat Selection (merged into Checkout sheet on step 2) */}
      {step === 'seats' && (
        <div className="relative mt-3 overflow-hidden rounded-3xl border border-white/25 bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f2942] p-4 sm:p-6 text-white shadow-[0_20px_50px_rgba(15,23,42,0.28)]">
          {/* Subtle ambient sky & gold accents */}
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#38bdf8]/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-12 left-10 h-36 w-36 rounded-full bg-[#fde68a]/15 blur-3xl" />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="h-16 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/25 bg-white/10 shadow-md sm:h-20 sm:w-28">
                <img
                  src={trip.bus_image_url || `${import.meta.env.BASE_URL}images/hero-bus.jpg`}
                  alt={trip.bus_name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-sky-400/20 border border-sky-300/35 px-2.5 py-0.5 text-[11px] font-bold text-sky-100">
                    {trip.bus_type}
                  </span>
                  <span className="text-xs font-semibold text-slate-300 truncate">{trip.bus_name}</span>
                  {busReg && (
                    <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#FDE68A]">
                      {busReg}
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 font-display text-xl font-extrabold text-white sm:text-2xl">
                  {trip.origin} → {trip.destination}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-slate-300">
                  {formatColomboDate(trip.departure_time)} · Departs {formatColomboTime(trip.departure_time)}
                  {trip.arrival_time ? ` · Arrives ${formatColomboTime(trip.arrival_time)}` : ''} · {formatDuration(trip.estimated_duration_mins)}
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-amber-300/30 bg-white/10 px-4 py-2.5 text-right backdrop-blur-md">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-200/90">Fare per seat</p>
              <p className="font-display text-xl font-extrabold text-[#FDE68A]">{formatLkr(trip.price_lkr)}</p>
              <p className="text-[10px] font-medium text-slate-300">+ {formatLkr(trip.service_fee_lkr)} service fee</p>
            </div>
          </div>

          <div className="relative z-10 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <TripDetail
              icon={<Clock className="h-3.5 w-3.5" />}
              label="Departs"
              value={formatColomboTime(trip.departure_time)}
              sub={`${trip.origin} · ${formatColomboDate(trip.departure_time)}`}
            />
            <TripDetail
              icon={<MapPin className="h-3.5 w-3.5" />}
              label="Arrives"
              value={trip.arrival_time ? formatColomboTime(trip.arrival_time) : 'Scheduled'}
              sub={
                trip.arrival_time
                  ? `${trip.destination} · ${formatColomboDate(trip.arrival_time)}`
                  : trip.destination
              }
            />
            <TripDetail
              icon={<CalendarDays className="h-3.5 w-3.5" />}
              label="Journey"
              value={formatDuration(trip.estimated_duration_mins)}
              sub={trip.distance_km ? `${trip.distance_km} km` : 'Intercity'}
            />
            <TripDetail
              icon={<BusFront className="h-3.5 w-3.5" />}
              label="Bus"
              value={busReg || trip.bus_type}
              sub={busReg ? `${trip.bus_name} · ${trip.bus_type}` : trip.bus_name}
            />
            <TripDetail
              icon={<Users className="h-3.5 w-3.5" />}
              label="Seats"
              value={`${trip.available_seats} of ${trip.total_seats} left`}
              sub={
                trip.hold_duration_seconds
                  ? `${Math.round(trip.hold_duration_seconds / 60)} min seat hold`
                  : `${trip.total_seats} seats total`
              }
            />
          </div>

          {trip.amenities && trip.amenities.length > 0 && (
            <div className="relative z-10 mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-3">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/90">
                Onboard
              </span>
              {trip.amenities.map((a) => (
                <span
                  key={a}
                  className="rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-100"
                >
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {step === 'seats' ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start animate-fade-in">
          {/* Left: Interactive Seat Map Deck */}
          <div className="rounded-3xl liquid-glass p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#2c3e50]">
                  Choose Your Seats
                </h2>
                <p className="text-xs font-medium text-[#34495e]">
                  Tap available seats on the deck, then assign Male or Female.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchSeatMap()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/75 bg-white/45 px-3 py-1.5 text-xs font-bold text-[#2c3e50] hover:bg-white/80 transition-all"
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

          {/* Right: Perforated Digital Boarding Pass Workspace */}
          <div className="space-y-4 lg:sticky lg:top-24">
            <div className="relative rounded-3xl liquid-glass shadow-[0_20px_50px_rgba(44,62,80,0.16),inset_0_1.5px_0_rgba(255,255,255,0.95)] overflow-hidden">
              {/* Top Midnight Sapphire Boarding Pass Stub */}
              <div className="bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f2942] px-5 py-4 text-white">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#bdc3c7]">
                    Ransilu Express · Digital Pass
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FDE68A]">
                    {selectedSeats.length}/10 seats
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-2xl font-extrabold tracking-tight text-white">
                      {trip.origin.slice(0, 3).toUpperCase()}
                    </p>
                    <p className="text-[11px] text-[#bdc3c7]">{trip.origin}</p>
                  </div>
                  <div className="flex flex-1 items-center gap-1.5 px-2">
                    <span className="h-2 w-2 rounded-full bg-[#FDE68A]" />
                    <span className="h-px flex-1 border-t border-dashed border-white/40" />
                    <span className="text-[11px] font-bold text-[#FDE68A]">
                      {formatDuration(trip.estimated_duration_mins)}
                    </span>
                    <span className="h-px flex-1 border-t border-dashed border-white/40" />
                    <span className="h-2 w-2 rounded-full bg-white" />
                  </div>
                  <div className="text-right">
                    <p className="font-display text-2xl font-extrabold tracking-tight text-white">
                      {trip.destination.slice(0, 3).toUpperCase()}
                    </p>
                    <p className="text-[11px] text-[#bdc3c7]">{trip.destination}</p>
                  </div>
                </div>
              </div>

              {/* Perforated Ticket Cutout Divider */}
              <div className="relative flex items-center">
                <span className="absolute -left-3 h-6 w-6 rounded-full bg-[#e6eef6] shadow-inner" />
                <div className="mx-5 my-0 h-px w-full border-t-2 border-dashed border-[#94a3b8]/55" />
                <span className="absolute -right-3 h-6 w-6 rounded-full bg-[#e6eef6] shadow-inner" />
              </div>

              <div className="p-4 sm:p-5 space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#2c3e50]">
                    Passenger &amp; Boarding Details
                  </h3>
                  <p className="text-[11px] font-medium text-[#34495e]">
                    {formatColomboDate(trip.departure_time)} · {formatColomboTime(trip.departure_time)}
                  </p>
                </div>
                <span className="rounded-full bg-[#2c3e50] px-3 py-1 text-xs font-bold text-[#FDE68A]">
                  {formatLkr(total)}
                </span>
              </div>

              {/* Boarding & Dropping Stops side-by-side */}
              {stops.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#34495e]">
                      Boarding Point
                    </label>
                    <select
                      value={boardingStop}
                      onChange={(e) => setBoardingStop(e.target.value)}
                      className="h-10 w-full rounded-xl border border-white/80 bg-white/55 backdrop-blur-md px-3 text-xs font-semibold text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                    >
                      {stops.filter((s) => s.is_boarding).map((s) => (
                        <option key={s.id} value={s.stop_name}>
                          {s.stop_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#34495e]">
                      Dropping Point
                    </label>
                    <select
                      value={droppingStop}
                      onChange={(e) => setDroppingStop(e.target.value)}
                      className="h-10 w-full rounded-xl border border-white/80 bg-white/55 backdrop-blur-md px-3 text-xs font-semibold text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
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

              {/* Selected Seats & Passenger Gender Cards */}
              {selectedSeats.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#2c3e50]/25 bg-white/30 px-4 py-8 text-center">
                  <p className="text-sm font-bold text-[#2c3e50]">No seats selected yet</p>
                  <p className="mt-1 text-xs text-[#34495e]">
                    Tap any light-grey seat on the bus layout to start building your ticket.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5">
                  {selectedSeats.map((pax) => {
                    const isFemale = pax.gender === 'female';
                    const isMale = pax.gender === 'male';
                    return (
                      <div
                        key={pax.seat_number}
                        className={`rounded-2xl border p-3.5 backdrop-blur-md transition-all animate-fade-in ${
                          isFemale
                            ? 'border-[#DB2777]/45 bg-[#FCE7F3]/75'
                            : isMale
                              ? 'border-[#2563EB]/45 bg-[#DBEAFE]/75'
                              : 'border-white/80 bg-white/55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex h-7 min-w-[34px] items-center justify-center rounded-lg px-2 text-xs font-extrabold text-white ${
                                isFemale
                                  ? 'bg-[#DB2777]'
                                  : isMale
                                    ? 'bg-[#2563EB]'
                                    : 'bg-[#2c3e50]'
                              }`}
                            >
                              #{pax.seat_number}
                            </span>
                            <span className="text-xs font-bold text-[#2c3e50]">
                              {isFemale ? 'Female Passenger ♀' : isMale ? 'Male Passenger ♂' : 'Assign Gender'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleSeat(pax.seat_number)}
                            className="rounded-full px-2 py-0.5 text-[11px] font-bold text-[#34495e] hover:bg-red-100 hover:text-red-700 transition-colors"
                          >
                            Remove
                          </button>
                        </div>

                        {/* Male / Female Pill Toggle */}
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => updatePassenger(pax.seat_number, { gender: 'male' })}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
                              isMale
                                ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs'
                                : 'border-white/80 bg-white/70 text-[#2c3e50] hover:border-[#2563EB]'
                            }`}
                          >
                            <span>♂</span>
                            <span>Male</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePassenger(pax.seat_number, { gender: 'female' })}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
                              isFemale
                                ? 'border-[#DB2777] bg-[#DB2777] text-white shadow-xs'
                                : 'border-white/80 bg-white/70 text-[#2c3e50] hover:border-[#DB2777]'
                            }`}
                          >
                            <span>♀</span>
                            <span>Female</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          placeholder="Passenger name (optional here)"
                          value={pax.name}
                          onChange={(e) => updatePassenger(pax.seat_number, { name: e.target.value })}
                          className="mt-2 h-9 w-full rounded-xl border border-white/80 bg-white/75 px-3 text-xs font-medium text-[#2c3e50] placeholder:text-[#64748b] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Fare Breakdown + CTA */}
              <div className="space-y-2 border-t border-white/50 pt-4 text-xs">
                <div className="flex justify-between font-medium text-[#34495e]">
                  <span>Base Fare ({selectedSeats.length} × {formatLkr(trip.price_lkr)})</span>
                  <span className="font-bold text-[#2c3e50]">{formatLkr(subtotal)}</span>
                </div>
                <div className="flex justify-between font-medium text-[#34495e]">
                  <span>Service Fee</span>
                  <span className="font-bold text-[#2c3e50]">{formatLkr(serviceFee)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-dashed border-[#2c3e50]/20 text-sm font-extrabold text-[#2c3e50]">
                  <span>Total Payable</span>
                  <span>{formatLkr(total)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submittingHold || selectedSeats.length === 0 || !allGendersAssigned}
                onClick={handleHoldAndContinue}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#2c3e50] text-sm font-bold text-[#ecf0f1] shadow-md hover:bg-[#34495e] disabled:cursor-not-allowed disabled:opacity-45 transition-all"
              >
                <Lock className="h-4 w-4" />
                <span>{submittingHold ? 'Locking Seats…' : 'Hold Seats & Continue'}</span>
              </button>
              {selectedSeats.length > 0 && !allGendersAssigned && (
                <p className="text-center text-[11px] font-bold text-amber-800">
                  Please assign Male or Female for every selected seat to continue.
                </p>
              )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Unified Single Liquid Glass Checkout Sheet (no 3 stacked cards) */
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
                  {trip.origin} → {trip.destination} · {formatColomboDate(trip.departure_time)} · {formatColomboTime(trip.departure_time)}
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

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#34495e]">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 077 123 4567"
                    className="h-11 w-full rounded-xl border border-white/80 bg-white/65 backdrop-blur-md px-3.5 text-sm font-medium text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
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

              {/* Payment Method Selector */}
              <div className="border-t border-[#bdc3c7]/60 pt-5 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#34495e]">
                  Payment Method
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('pay_at_boarding')}
                    className={`rounded-2xl border p-3.5 text-left transition-all ${
                      paymentMethod === 'pay_at_boarding'
                        ? 'border-[#2c3e50] bg-[#2c3e50] text-[#ecf0f1] shadow-sm'
                        : 'border-white/80 bg-white/50 text-[#2c3e50] hover:bg-white/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">Pay at Boarding</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          paymentMethod === 'pay_at_boarding'
                            ? 'bg-emerald-400/20 text-emerald-300'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        Active
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] ${
                        paymentMethod === 'pay_at_boarding' ? 'text-[#bdc3c7]' : 'text-[#34495e]'
                      }`}
                    >
                      Pay cash at the counter or conductor before departure.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('online_pending')}
                    className={`rounded-2xl border p-3.5 text-left transition-all ${
                      paymentMethod === 'online_pending'
                        ? 'border-[#2c3e50] bg-[#2c3e50] text-[#ecf0f1] shadow-sm'
                        : 'border-white/80 bg-white/50 text-[#2c3e50] hover:bg-white/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">Online Payment</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          paymentMethod === 'online_pending'
                            ? 'bg-[#FDE68A]/20 text-[#FDE68A]'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        Gateway Ready
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] ${
                        paymentMethod === 'online_pending' ? 'text-[#bdc3c7]' : 'text-[#34495e]'
                      }`}
                    >
                      Card / Bank transfer verified via payment webhook.
                    </p>
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Integrated Dark Slate Summary Column */}
            <div className="flex flex-col justify-between bg-gradient-to-b from-[#2c3e50] to-[#34495e] p-5 sm:p-8 text-[#ecf0f1]">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/15 pb-3">
                  <h3 className="font-display text-base font-bold text-white">Fare Summary</h3>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FDE68A]">
                    {trip.bus_type}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  {selectedSeats.map((s) => (
                    <div key={s.seat_number} className="flex items-center justify-between">
                      <span className="font-medium text-[#ecf0f1]">
                        Seat #{s.seat_number} ({s.gender === 'female' ? 'Female ♀' : 'Male ♂'})
                      </span>
                      <span className="font-bold text-white">{formatLkr(trip.price_lkr)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-[#bdc3c7] pt-3 border-t border-white/15">
                    <span>Service Fee</span>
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
                disabled={submittingConfirm}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ecf0f1] text-sm font-extrabold text-[#2c3e50] shadow-md hover:bg-white disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {submittingConfirm
                    ? 'Processing…'
                    : paymentMethod === 'online_pending'
                      ? 'Proceed to Payment'
                      : 'Confirm Reservation'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Gender Selection Popup Modal when clicking a seat — Translucent Liquid Glass */}
      {genderModalSeat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c3e50]/35 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Select passenger gender for seat ${genderModalSeat}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCancelGenderModal();
          }}
        >
          <div className="animate-fade-in w-full max-w-sm rounded-3xl border border-white/60 bg-gradient-to-br from-white/25 via-[#ecf0f1]/15 to-white/10 backdrop-blur-3xl p-6 shadow-[0_24px_64px_rgba(15,23,42,0.38),inset_0_1.5px_1px_rgba(255,255,255,0.8),inset_0_-1.5px_1px_rgba(255,255,255,0.35)] text-center space-y-5">
            <div>
              <span className="inline-flex h-11 min-w-[48px] items-center justify-center rounded-2xl bg-[#2c3e50]/80 border border-white/40 px-3 font-display text-base font-extrabold text-[#FDE68A] backdrop-blur-md shadow-sm">
                #{genderModalSeat}
              </span>
              <h3 className="mt-3 font-display text-xl font-extrabold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
                Select Passenger Gender
              </h3>
              <p className="mt-1 text-xs font-semibold text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                Choose who will occupy Seat #{genderModalSeat}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleAssignGenderFromModal(genderModalSeat, 'male')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#60A5FA]/80 bg-[#2563EB]/25 backdrop-blur-xl py-5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] hover:bg-[#2563EB]/85 transition-all"
              >
                <span className="text-3xl leading-none font-bold drop-shadow">♂</span>
                <span className="text-sm font-extrabold drop-shadow">Male</span>
              </button>

              <button
                type="button"
                onClick={() => handleAssignGenderFromModal(genderModalSeat, 'female')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#F472B6]/80 bg-[#DB2777]/25 backdrop-blur-xl py-5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] hover:bg-[#DB2777]/85 transition-all"
              >
                <span className="text-3xl leading-none font-bold drop-shadow">♀</span>
                <span className="text-sm font-extrabold drop-shadow">Female</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCancelGenderModal}
              className="w-full rounded-xl border border-white/50 bg-white/15 backdrop-blur-md py-2.5 text-xs font-bold text-white hover:bg-white/30 transition-colors"
            >
              Cancel Seat #{genderModalSeat}
            </button>
          </div>
        </div>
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
    </div>
  );
}
