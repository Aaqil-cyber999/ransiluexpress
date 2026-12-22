import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bus,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  LogOut,
  Mail,
  MapPin,
  Phone,
  QrCode,
  RefreshCw,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import type { BusLayoutConfig, UserProfile } from '../types/booking';
import { AdminSeatMap, type AdminSeatInfo } from '../admin/AdminSeatMap';
import { TicketScannerModal } from '../components/TicketScannerModal';

interface ConductorTrip {
  id: string;
  departure_time: string;
  price_lkr: number;
  status: string;
  blocked_seats: string[] | null;
  routes: { origin: string; destination: string } | null;
  buses: {
    id: string;
    name: string;
    registration_number: string;
    bus_type: string;
    total_seats: number;
    layout_config: BusLayoutConfig | null;
  } | null;
}

interface SeatDetail extends AdminSeatInfo {
  seat_number: string;
  boarding_stop?: string | null;
  dropping_stop?: string | null;
  customer_email?: string | null;
  price_lkr?: number | null;
  total_amount_lkr?: number | null;
  payment_status?: string | null;
  created_at?: string | null;
}

type DateScope = 'today' | 'tomorrow' | 'week' | 'all';

function colomboYmd(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function addDaysYmd(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return colomboYmd(d);
}

export function ConductorApp({
  profile,
  onSignOut,
}: {
  profile: UserProfile;
  onSignOut: () => Promise<void> | void;
}) {
  const [trips, setTrips] = useState<ConductorTrip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [dateScope, setDateScope] = useState<DateScope>('today');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);

  const [seatDetails, setSeatDetails] = useState<Record<string, SeatDetail>>({});
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [activeSeatNumber, setActiveSeatNumber] = useState<string | null>(null);

  const [scanOpen, setScanOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);

  const assignedBusId = useMemo(() => {
    const perms = profile.permissions as Record<string, unknown> | null | undefined;
    const raw = perms?.conductor_bus_id;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  }, [profile.permissions]);

  const loadTrips = useCallback(async () => {
    setLoadingTrips(true);
    setError(null);
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endRange = new Date(now);
    endRange.setDate(endRange.getDate() + 31);

    let query = supabase
      .from('trips')
      .select(
        'id, departure_time, price_lkr, status, blocked_seats, routes(origin, destination), buses(id, name, registration_number, bus_type, total_seats, layout_config)'
      )
      .gte('departure_time', startOfToday.toISOString())
      .lte('departure_time', endRange.toISOString())
      .neq('status', 'cancelled')
      .order('departure_time', { ascending: true })
      .limit(100);

    if (assignedBusId) {
      query = query.eq('bus_id', assignedBusId);
    }

    const { data, error: err } = await query;

    const tripsCacheKey = `ransilu_cond_trips_${assignedBusId || 'all'}`;
    if (err) {
      try {
        const raw = localStorage.getItem(tripsCacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          setTrips(parsed.trips || []);
          setOfflineCachedAt(parsed.savedAt || null);
          setError('Offline mode — showing saved trips cache.');
          setLoadingTrips(false);
          return;
        }
      } catch {
        // ignore cache error
      }
      setError(err.message);
      setTrips([]);
    } else {
      const nextTrips = (data || []) as unknown as ConductorTrip[];
      setTrips(nextTrips);
      setOfflineCachedAt(null);
      try {
        localStorage.setItem(
          tripsCacheKey,
          JSON.stringify({ trips: nextTrips, savedAt: new Date().toISOString() })
        );
      } catch {
        // ignore storage quota errors
      }
    }
    setLoadingTrips(false);
  }, [assignedBusId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const todayYmd = useMemo(() => colomboYmd(new Date()), []);
  const tomorrowYmd = useMemo(() => addDaysYmd(1), []);
  const weekEndYmd = useMemo(() => addDaysYmd(7), []);

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      const ymd = colomboYmd(t.departure_time);
      if (dateScope === 'today') return ymd === todayYmd;
      if (dateScope === 'tomorrow') return ymd === tomorrowYmd;
      if (dateScope === 'week') return ymd >= todayYmd && ymd <= weekEndYmd;
      return true;
    });
  }, [trips, dateScope, todayYmd, tomorrowYmd, weekEndYmd]);

  useEffect(() => {
    if (filteredTrips.length === 0) {
      setSelectedTripId(null);
      return;
    }
    if (!selectedTripId || !filteredTrips.some((t) => t.id === selectedTripId)) {
      setSelectedTripId(filteredTrips[0].id);
    }
  }, [filteredTrips, selectedTripId]);

  const selectedTrip = useMemo(
    () => filteredTrips.find((t) => t.id === selectedTripId) || null,
    [filteredTrips, selectedTripId]
  );

  const loadSeatDetails = useCallback(async (trip: ConductorTrip | null) => {
    if (!trip) {
      setSeatDetails({});
      return;
    }
    setLoadingSeats(true);
    setError(null);

    const { data, error: err } = await supabase
      .from('seat_reservations')
      .select(
        'seat_number, status, passenger_name, passenger_gender, price_lkr, expires_at, booking_id, bookings!seat_reservations_booking_id_fkey(booking_ref, status, customer_name, customer_phone, customer_email, boarding_stop, dropping_stop, total_amount_lkr, created_at, payments(status))'
      )
      .eq('trip_id', trip.id)
      .in('status', ['confirmed', 'held']);

    const seatCacheKey = `ransilu_cond_seats_${trip.id}`;
    if (err) {
      try {
        const raw = localStorage.getItem(seatCacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          setSeatDetails(parsed.seats || {});
          setOfflineCachedAt(parsed.savedAt || null);
          setError('Offline mode — showing saved passenger manifest.');
          setLoadingSeats(false);
          return;
        }
      } catch {
        // ignore cache error
      }
      setError(err.message);
      setLoadingSeats(false);
      return;
    }

    const map: Record<string, SeatDetail> = {};
    for (const s of trip.blocked_seats || []) {
      map[s] = { seat_number: s, status: 'blocked' };
    }

    for (const row of (data || []) as any[]) {
      const booking = Array.isArray(row.bookings) ? row.bookings[0] : row.bookings;
      const payments: Array<{ status: string }> = booking?.payments || [];
      const isPaid = payments.some((p) => p.status === 'verified');
      const isActiveHold =
        row.status === 'held' &&
        (!row.expires_at || new Date(row.expires_at).getTime() > Date.now());

      if (row.status === 'held' && !isActiveHold) continue;

      map[row.seat_number] = {
        seat_number: row.seat_number,
        status: row.status === 'confirmed' ? 'confirmed' : 'held',
        passenger_name: row.passenger_name || booking?.customer_name || null,
        passenger_gender: row.passenger_gender || null,
        booking_ref: booking?.booking_ref || null,
        customer_name: booking?.customer_name || null,
        customer_phone: booking?.customer_phone || null,
        customer_email: booking?.customer_email || null,
        boarding_stop: booking?.boarding_stop || null,
        dropping_stop: booking?.dropping_stop || null,
        booking_status: booking?.status || null,
        price_lkr: row.price_lkr ?? trip.price_lkr,
        total_amount_lkr: booking?.total_amount_lkr ?? null,
        payment_status: isPaid ? 'verified' : booking?.status || 'pending',
        expires_at: row.expires_at || null,
        created_at: booking?.created_at || null,
      };
    }

    setSeatDetails(map);
    setOfflineCachedAt(null);
    try {
      localStorage.setItem(
        seatCacheKey,
        JSON.stringify({ seats: map, savedAt: new Date().toISOString() })
      );
    } catch {
      // ignore storage quota errors
    }
    setLoadingSeats(false);
  }, []);

  useEffect(() => {
    loadSeatDetails(selectedTrip);
  }, [selectedTrip, loadSeatDetails]);

  const counts = useMemo(() => {
    const layoutSeats = selectedTrip?.buses?.layout_config?.seats || [];
    const total = layoutSeats.length || selectedTrip?.buses?.total_seats || 0;
    let booked = 0;
    let held = 0;
    let blocked = 0;
    for (const s of Object.values(seatDetails)) {
      if (s.status === 'confirmed') booked++;
      else if (s.status === 'held') held++;
      else if (s.status === 'blocked') blocked++;
    }
    const available = Math.max(0, total - booked - held - blocked);
    return { total, booked, held, blocked, available };
  }, [selectedTrip, seatDetails]);

  const activeSeat = activeSeatNumber
    ? seatDetails[activeSeatNumber] || { seat_number: activeSeatNumber, status: 'available' as const }
    : null;

  return (
    <div
      className="min-h-screen w-full pb-12"
      style={{ background: 'linear-gradient(160deg, #FFFFFF 0%, #E1E5F2 50%, #BFDBF7 100%)' }}
    >
      {/* Top Ocean Header */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] text-white shadow-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#BFDBF7] text-[#022B3A] shadow-sm">
              <Bus className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-[#BFDBF7]">
                Ransilu Express · Conductor
              </p>
              <p className="truncate text-sm font-extrabold">
                {profile.full_name || 'Conductor'}
                {assignedBusId && trips[0]?.buses?.registration_number
                  ? ` · ${trips[0].buses.registration_number}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-extrabold text-[#022B3A] shadow-sm transition hover:bg-[#BFDBF7] active:scale-95"
            >
              <QrCode className="h-4 w-4 text-[#1F7A8C]" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={() => onSignOut()}
              aria-label="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition hover:bg-white/20 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 pt-5 sm:px-6">
        {/* Big Scan QR Callout */}
        <button
          type="button"
          onClick={() => setScanOpen(true)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#1F7A8C]/30 bg-gradient-to-r from-[#022B3A] via-[#0B465A] to-[#1F7A8C] p-4 text-left text-white shadow-lg transition hover:brightness-105 active:scale-[0.99]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#BFDBF7]/20 ring-1 ring-white/25">
              <QrCode className="h-6 w-6 text-[#BFDBF7]" />
            </span>
            <div>
              <p className="text-sm font-extrabold">Scan Passenger Ticket QR</p>
              <p className="text-xs text-[#BFDBF7]/90">
                Point camera at the QR code or enter booking ref to verify
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-extrabold text-[#022B3A]">
            Open
          </span>
        </button>

        {/* Date Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['today', 'Today'],
                ['tomorrow', 'Tomorrow'],
                ['week', 'This Week'],
                ['all', 'All (30 Days)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDateScope(id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  dateScope === id
                    ? 'bg-[#022B3A] text-white shadow-sm'
                    : 'border border-[#BFDBF7] bg-white/90 text-[#022B3A] hover:bg-[#BFDBF7]/40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              loadTrips();
              loadSeatDetails(selectedTrip);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBF7] bg-white px-3 py-1.5 text-xs font-bold text-[#022B3A] hover:bg-[#BFDBF7]/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSeats || loadingTrips ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${offlineCachedAt ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
            {error}
            {offlineCachedAt ? ` (Last synced ${formatColomboTime(offlineCachedAt)})` : ''}
          </div>
        )}

        {/* Trip Selector Cards */}
        {loadingTrips ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl border border-[#BFDBF7] bg-white/80" />
            ))}
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="rounded-2xl border border-[#BFDBF7] bg-white/95 p-8 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-[#1F7A8C]" />
            <p className="mt-2 text-sm font-bold text-[#022B3A]">No trips scheduled</p>
            <p className="mt-1 text-xs text-slate-500">
              Try switching to Tomorrow, This Week, or All (30 Days).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filteredTrips.map((t) => {
              const active = t.id === selectedTripId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTripId(t.id)}
                  className={`rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${
                    active
                      ? 'border-[#1F7A8C] bg-[#022B3A] text-white shadow-md'
                      : 'border-[#BFDBF7] bg-white/95 text-[#022B3A] hover:border-[#1F7A8C]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold">
                        {t.routes?.origin || '—'} → {t.routes?.destination || '—'}
                      </p>
                      <p className={`mt-0.5 truncate text-[11px] font-semibold ${active ? 'text-[#BFDBF7]' : 'text-slate-500'}`}>
                        {t.buses?.name || 'Coach'} · {t.buses?.registration_number || '—'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        active ? 'bg-[#1F7A8C] text-white' : 'bg-[#E1E5F2] text-[#022B3A]'
                      }`}
                    >
                      {formatColomboTime(t.departure_time)}
                    </span>
                  </div>
                  <div className={`mt-2 flex items-center gap-3 text-[11px] ${active ? 'text-white/80' : 'text-slate-500'}`}>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" />
                      {formatColomboDate(t.departure_time)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Bus className="h-3 w-3" />
                      {t.buses?.bus_type || 'Express'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Full Bus Seat View */}
        {selectedTrip && (
          <section className="rounded-3xl border border-[#BFDBF7] bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-[#022B3A]">
                  {selectedTrip.routes?.origin} → {selectedTrip.routes?.destination}
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  {formatColomboDate(selectedTrip.departure_time)} · {formatColomboTime(selectedTrip.departure_time)} · Tap any seat to view details
                </p>
              </div>
              <span className="rounded-full bg-[#E1E5F2] px-3 py-1 text-[11px] font-bold text-[#022B3A]">
                {selectedTrip.buses?.registration_number}
              </span>
            </div>

            {/* Occupancy Summary */}
            <div className="mt-3 grid grid-cols-4 gap-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-center">
                <p className="text-base font-extrabold text-emerald-700">{counts.available}</p>
                <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700/80">Free</p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-center">
                <p className="text-base font-extrabold text-blue-700">{counts.booked}</p>
                <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700/80">Booked</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-center">
                <p className="text-base font-extrabold text-amber-700">{counts.held}</p>
                <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700/80">Held</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-100 px-2.5 py-2 text-center">
                <p className="text-base font-extrabold text-slate-700">{counts.blocked}</p>
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Blocked</p>
              </div>
            </div>

            <div className="mt-4">
              {loadingSeats ? (
                <div className="h-72 animate-pulse rounded-2xl bg-[#E1E5F2]/60" />
              ) : selectedTrip.buses?.layout_config ? (
                <AdminSeatMap
                  layout={selectedTrip.buses.layout_config}
                  seats={seatDetails}
                  selected={activeSeatNumber ? [activeSeatNumber] : []}
                  onSeatClick={(seatNumber) => setActiveSeatNumber(seatNumber)}
                  showLegend
                />
              ) : (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No bus seat layout configured for this trip.
                </p>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Seat Details Modal / Bottom Sheet */}
      {activeSeat && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#022B3A]/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setActiveSeatNumber(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-12 min-w-[52px] flex-col items-center justify-center rounded-2xl px-2.5 text-white ${
                    activeSeat.status === 'confirmed'
                      ? activeSeat.passenger_gender === 'female'
                        ? 'bg-[#DB2777]'
                        : 'bg-[#2563EB]'
                      : activeSeat.status === 'held'
                        ? 'bg-amber-500'
                        : activeSeat.status === 'blocked'
                          ? 'bg-slate-500'
                          : 'bg-emerald-600'
                  }`}
                >
                  <span className="text-[8px] font-bold uppercase tracking-widest opacity-85">Seat</span>
                  <span className="text-base font-extrabold leading-none">{activeSeat.seat_number}</span>
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-[#022B3A]">
                    Seat {activeSeat.seat_number}
                  </h3>
                  <p className="text-xs font-bold text-slate-500">
                    {activeSeat.status === 'confirmed'
                      ? activeSeat.passenger_gender === 'female'
                        ? 'Booked · Female Passenger ♀'
                        : activeSeat.passenger_gender === 'male'
                          ? 'Booked · Male Passenger ♂'
                          : 'Booked'
                      : activeSeat.status === 'held'
                        ? 'Temporarily Held'
                        : activeSeat.status === 'blocked'
                          ? 'Blocked by Admin'
                          : 'Available Seat'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSeatNumber(null)}
                aria-label="Close seat details"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeSeat.status === 'available' ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-[#022B3A]">Seat is empty &amp; available</p>
                <p className="mt-1 text-xs text-slate-500">
                  No passenger has reserved Seat {activeSeat.seat_number} on this trip.
                </p>
              </div>
            ) : activeSeat.status === 'blocked' ? (
              <div className="py-6 text-center">
                <p className="text-sm font-bold text-slate-700">This seat is blocked</p>
                <p className="mt-1 text-xs text-slate-500">
                  Blocked seats cannot be booked online.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {/* Passenger Name */}
                <div className="flex items-center gap-3 rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                  <User className="h-4 w-4 shrink-0 text-[#1F7A8C]" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Passenger</p>
                    <p className="truncate text-sm font-bold text-[#022B3A]">
                      {activeSeat.passenger_name || activeSeat.customer_name || 'Passenger'}
                    </p>
                  </div>
                </div>

                {/* Booking Ref & Payment Status */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <Ticket className="h-3 w-3 text-[#1F7A8C]" /> Booking Ref
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-[#022B3A]">
                      {activeSeat.booking_ref || '—'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Payment</p>
                    <p
                      className={`mt-0.5 text-sm font-extrabold ${
                        activeSeat.payment_status === 'verified' ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {activeSeat.payment_status === 'verified'
                        ? 'Card Paid'
                        : (activeSeat.booking_status || 'Pending').replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>

                {/* Phone with tap-to-call */}
                {activeSeat.customer_phone && (
                  <a
                    href={`tel:${activeSeat.customer_phone}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 transition hover:bg-emerald-100"
                  >
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 text-emerald-700" />
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80">Phone</p>
                        <p className="text-sm font-extrabold text-emerald-900">{activeSeat.customer_phone}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white">
                      Call
                    </span>
                  </a>
                )}

                {/* Boarding & Dropping */}
                {(activeSeat.boarding_stop || activeSeat.dropping_stop) && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeSeat.boarding_stop && (
                      <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                        <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <MapPin className="h-3 w-3 text-emerald-600" /> Boarding
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-[#022B3A]">{activeSeat.boarding_stop}</p>
                      </div>
                    )}
                    {activeSeat.dropping_stop && (
                      <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                        <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <MapPin className="h-3 w-3 text-rose-500" /> Dropping
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-[#022B3A]">{activeSeat.dropping_stop}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Fare & Email */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Seat Fare</p>
                    <p className="mt-0.5 text-sm font-extrabold text-[#022B3A]">
                      {activeSeat.price_lkr != null ? formatLkr(activeSeat.price_lkr) : '—'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Booking Total</p>
                    <p className="mt-0.5 text-sm font-extrabold text-[#022B3A]">
                      {activeSeat.total_amount_lkr != null ? formatLkr(activeSeat.total_amount_lkr) : '—'}
                    </p>
                  </div>
                </div>

                {activeSeat.customer_email && (
                  <div className="flex items-center gap-2 rounded-2xl border border-[#E1E5F2] bg-[#F8FAFC] px-3.5 py-2 text-xs text-slate-600">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#1F7A8C]" />
                    <span className="truncate">{activeSeat.customer_email}</span>
                  </div>
                )}

                {activeSeat.expires_at && activeSeat.status === 'held' && (
                  <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    Hold expires {formatColomboTime(activeSeat.expires_at)}
                  </div>
                )}

                {activeSeat.booking_ref && (
                  <Link
                    to={`/verify/${activeSeat.booking_ref}`}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#022B3A] px-4 py-3 text-xs font-extrabold text-white transition hover:bg-[#1F7A8C]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Full Ticket Details
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* QR Scanner Modal */}
      <TicketScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  );
}

export default ConductorApp;
