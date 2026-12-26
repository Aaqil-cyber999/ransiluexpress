import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  CalendarClock,
  CalendarDays,
  Clock,
  EyeOff,
  FileDown,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatDuration, formatLkr } from '../lib/format';
import { tripStatusMeta } from '../admin/adminUtils';
import { AdminSeatMap, type AdminSeatInfo } from '../admin/AdminSeatMap';
import type { BusLayoutConfig } from '../types/booking';
import { MBadge, MEmpty, MError, MRefresh, MSkeleton, Sheet, mCard } from './OwnerUi';
import { normalizeDays, type DayKey } from '../lib/operatingDays';

type OwnerTab = 'home' | 'bookings' | 'trips' | 'more' | 'buses' | 'charges';

interface HomeTrip {
  id: string;
  departure_time: string;
  arrival_time: string | null;
  price_lkr: number;
  service_fee_lkr: number;
  hold_duration_seconds: number | null;
  status: string;
  blocked_seats: string[] | null;
  routes: {
    origin: string;
    destination: string;
    distance_km: number | null;
    estimated_duration_mins: number | null;
  } | null;
  buses: {
    name: string;
    registration_number: string;
    total_seats: number;
    bus_type: string | null;
    amenities: string[] | null;
    operating_days?: string[] | null;
    layout_config: BusLayoutConfig | null;
  } | null;
}

interface HomeBooking {
  id: string;
  booking_ref: string;
  customer_name: string | null;
  customer_phone: string | null;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trip_id: string;
  seat_reservations: Array<{ seat_number: string; status: string }> | null;
  payments: Array<{ status: string }> | null;
  trips: { departure_time: string; routes: { origin: string; destination: string } | null } | null;
}

interface HomePayment {
  id: string;
  amount_lkr: number;
  provider: string;
  status: string;
  verified_at: string | null;
  created_at: string;
}

interface SeatResRow {
  trip_id: string;
  seat_number: string;
  status: string;
  expires_at: string | null;
  passenger_name?: string | null;
  passenger_gender?: string | null;
  booking_id?: string | null;
}

interface WaitlistEntry {
  id: string;
  queue_position: number;
  customer_name: string;
  customer_phone: string;
  seats_needed: number;
  status: string;
  offer_expires_at: string | null;
}

interface SeatStats {
  booked: number;
  total: number;
  remaining: number;
}

function colomboDay(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function TripInfo({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900" title={value}>
        {value}
      </p>
      {sub && (
        <p className="truncate text-[10px] font-medium text-slate-500" title={sub}>
          {sub}
        </p>
      )}
    </div>
  );
}

export function OwnerHome({
  onOpenTab,
  onExportPdf,
  exportingPdf,
}: {
  onOpenTab: (tab: OwnerTab) => void;
  onExportPdf?: () => void;
  exportingPdf?: boolean;
}) {
  const [trips, setTrips] = useState<HomeTrip[]>([]);
  const [bookings, setBookings] = useState<HomeBooking[]>([]);
  const [payments, setPayments] = useState<HomePayment[]>([]);
  const [seatRes, setSeatRes] = useState<SeatResRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [emergencyMsg, setEmergencyMsg] = useState('');
  const [emergencyActive, setEmergencyActive] = useState(false);
  const [stoppingEmergency, setStoppingEmergency] = useState(false);
  const [tripWaitlist, setTripWaitlist] = useState<WaitlistEntry[]>([]);
  const [loadingWaitlist, setLoadingWaitlist] = useState(false);

  const loadEmergency = useCallback(async () => {
    const { data } = await supabase
      .from('emergency_notices')
      .select('message, is_active')
      .eq('id', 1)
      .maybeSingle();
    if (data) {
      setEmergencyMsg(data.message || '');
      setEmergencyActive(Boolean(data.is_active));
    }
  }, []);

  const stopEmergencyNotice = async () => {
    setStoppingEmergency(true);
    const { error: err } = await supabase
      .from('emergency_notices')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', 1);
    setStoppingEmergency(false);
    if (err) {
      setError(err.message);
      return;
    }
    setEmergencyActive(false);
  };

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const startOfTodayColombo = new Date(
      `${colomboDay(new Date().toISOString())}T00:00:00+05:30`
    ).toISOString();
    const [tripRes, bookRes, payRes] = await Promise.all([
      supabase
        .from('trips')
        .select(
          'id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats, routes(origin, destination, distance_km, estimated_duration_mins), buses(name, registration_number, total_seats, bus_type, amenities, operating_days, layout_config)'
        )
        .gte('departure_time', startOfTodayColombo)
        .neq('status', 'cancelled')
        .order('departure_time', { ascending: true })
        .limit(120),
      supabase
        .from('bookings')
        .select(
          'id, booking_ref, customer_name, customer_phone, status, total_amount_lkr, created_at, trip_id, seat_reservations(seat_number, status), payments(status), trips!bookings_trip_id_fkey(departure_time, routes(origin, destination))'
        )
        .order('created_at', { ascending: false })
        .limit(400),
      supabase.from('payments').select('id, amount_lkr, provider, status, verified_at, created_at').eq('status', 'verified').limit(2000),
    ]);

    if (tripRes.error) setError(tripRes.error.message);
    else {
      const allRows = (tripRes.data || []) as unknown as HomeTrip[];
      const rows = allRows.filter((t) => {
        const days = normalizeDays(t.buses?.operating_days);
        const weekday = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Colombo',
          weekday: 'short',
        })
          .format(new Date(t.departure_time))
          .toLowerCase()
          .slice(0, 3) as DayKey;
        return days.includes(weekday);
      });
      setTrips(rows);
      const ids = rows.map((t) => t.id);
      if (ids.length > 0) {
        const { data: resData } = await supabase
          .from('seat_reservations')
          .select('trip_id, seat_number, status, expires_at, passenger_name, passenger_gender, booking_id')
          .in('trip_id', ids)
          .in('status', ['confirmed', 'held'])
          .limit(2000);
        setSeatRes((resData || []) as SeatResRow[]);
      } else {
        setSeatRes([]);
      }
    }
    if (bookRes.error) setError((prev) => prev || bookRes.error?.message || null);
    else setBookings((bookRes.data || []) as unknown as HomeBooking[]);
    if (payRes.error) setError((prev) => prev || payRes.error?.message || null);
    else setPayments((payRes.data || []) as HomePayment[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
    void loadEmergency();
  }, [load, loadEmergency]);

  useEffect(() => {
    const channel = supabase
      .channel('owner-home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_notices' }, () => {
        void loadEmergency();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, loadEmergency]);

  const data = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const month = today.slice(0, 7);
    const now = Date.now();

    const BOOKING_CHARGE_LKR = 50;

    let todayMoney = 0;
    let monthMoney = 0;
    let totalCardMoney = 0;
    for (const p of payments) {
      const amt = p.amount_lkr || 0;
      const prov = (p.provider || '').toLowerCase();
      const isCardOrOnline = !prov || prov === 'card' || prov === 'payhere' || prov === 'stripe' || prov === 'webxpay' || prov === 'online';
      if (!isCardOrOnline) continue;
      totalCardMoney += amt;
      const day = colomboDay(p.verified_at || p.created_at);
      if (day === today) todayMoney += amt;
      if (day.slice(0, 7) === month) monthMoney += amt;
    }

    const activeBookings = bookings.filter((b) =>
      ['confirmed', 'awaiting_payment', 'payment_verifying', 'held'].includes(b.status)
    );
    const todaysBookings = activeBookings.filter((b) => colomboDay(b.created_at) === today);
    const monthBookings = activeBookings.filter((b) => colomboDay(b.created_at).slice(0, 7) === month);
    const todayBookingCharge = todaysBookings.length * BOOKING_CHARGE_LKR;
    const monthBookingCharge = monthBookings.length * BOOKING_CHARGE_LKR;

    const unpaid = bookings.filter(
      (b) =>
        ['confirmed', 'awaiting_payment', 'payment_verifying'].includes(b.status) &&
        !(b.payments || []).some((p) => p.status === 'verified')
    );
    const unpaidAmount = unpaid.reduce((s, b) => s + (b.total_amount_lkr || 0), 0);

    const seatMap = new Map<string, SeatStats>();
    for (const t of trips) {
      const total = t.buses?.total_seats || 0;
      const blocked = (t.blocked_seats || []).length;
      seatMap.set(t.id, { booked: 0, total: Math.max(0, total - blocked), remaining: Math.max(0, total - blocked) });
    }
    for (const r of seatRes) {
      const entry = seatMap.get(r.trip_id);
      if (!entry) continue;
      if (r.status === 'confirmed') {
        entry.booked += 1;
      } else if (r.status === 'held' && r.expires_at && new Date(r.expires_at).getTime() > now) {
        entry.booked += 1;
      }
    }
    for (const entry of seatMap.values()) {
      entry.remaining = Math.max(0, entry.total - entry.booked);
    }

    const upcoming = trips.filter((t) => new Date(t.departure_time).getTime() >= now);
    const todayTrips = upcoming.filter((t) => colomboDay(t.departure_time) === today);
    const recentBookings = bookings.slice(0, 6);

    return {
      todayMoney,
      monthMoney,
      totalCardMoney,
      todayBookingCharge,
      monthBookingCharge,
      todaysBookings: todaysBookings.length,
      monthBookingsCount: monthBookings.length,
      unpaidCount: unpaid.length,
      unpaidAmount,
      seatMap,
      upcoming,
      todayTrips,
      recentBookings,
    };
  }, [trips, bookings, payments, seatRes]);

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || null,
    [trips, selectedTripId]
  );

  useEffect(() => {
    if (!selectedTripId) {
      setTripWaitlist([]);
      return;
    }
    let active = true;
    setLoadingWaitlist(true);
    supabase
      .from('trip_waitlist')
      .select('id, queue_position, customer_name, customer_phone, seats_needed, status, offer_expires_at')
      .eq('trip_id', selectedTripId)
      .in('status', ['waiting', 'offered'])
      .order('queue_position', { ascending: true })
      .then(({ data }) => {
        if (active) {
          setTripWaitlist((data || []) as WaitlistEntry[]);
          setLoadingWaitlist(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedTripId]);

  const tripSeatInfo = useMemo(() => {
    if (!selectedTrip) return null;
    const capacity = selectedTrip.buses?.total_seats || 0;
    const blocked = (selectedTrip.blocked_seats || []).length;
    const rows = seatRes.filter((r) => r.trip_id === selectedTrip.id);
    const now = Date.now();
    const confirmed = rows.filter((r) => r.status === 'confirmed').length;
    const held = rows.filter(
      (r) => r.status === 'held' && r.expires_at && new Date(r.expires_at).getTime() > now
    ).length;
    return {
      capacity,
      blocked,
      confirmed,
      held,
      remaining: Math.max(0, capacity - blocked - confirmed - held),
    };
  }, [selectedTrip, seatRes]);

  const tripBookings = useMemo(
    () =>
      selectedTrip
        ? bookings.filter((b) => b.trip_id === selectedTrip.id && b.status !== 'cancelled')
        : [],
    [bookings, selectedTrip]
  );

  const selectedTripSeatMap = useMemo(() => {
    const map: Record<string, AdminSeatInfo> = {};
    if (!selectedTrip) return map;
    for (const s of selectedTrip.blocked_seats || []) {
      map[s] = { status: 'blocked' };
    }
    const bookingById = new Map<string, HomeBooking>();
    for (const b of bookings) bookingById.set(b.id, b);
    const now = Date.now();
    for (const sr of seatRes) {
      if (sr.trip_id !== selectedTrip.id) continue;
      if (sr.status === 'held' && (!sr.expires_at || new Date(sr.expires_at).getTime() <= now)) continue;
      const b = sr.booking_id ? bookingById.get(sr.booking_id) : undefined;
      map[sr.seat_number] = {
        status: sr.status === 'confirmed' ? 'confirmed' : 'held',
        passenger_name: sr.passenger_name || b?.customer_name || null,
        passenger_gender: sr.passenger_gender || null,
        booking_ref: b?.booking_ref || null,
        customer_name: b?.customer_name || null,
        customer_phone: b?.customer_phone || null,
        booking_status: b?.status || null,
        expires_at: sr.expires_at || null,
      };
    }
    return map;
  }, [selectedTrip, seatRes, bookings]);

  if (loading) return <MSkeleton />;

  const tripsToShow = (data.todayTrips.length > 0 ? data.todayTrips : data.upcoming).slice(0, 6);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-900">Today at a glance</h2>
          <p className="text-[11px] text-slate-500">{formatColomboDate(new Date().toISOString())}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenTab('buses')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95"
          >
            <CalendarDays className="h-3.5 w-3.5 text-indigo-600" /> Buses on/off
          </button>
          <MRefresh onClick={() => load(true)} busy={refreshing} />
        </div>
      </div>

      <MError message={error} />

      {/* Live Emergency Notice Control Card (shown when active) */}
      {emergencyActive && emergencyMsg.trim() && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-[#7f1d1d] via-[#991b1b] to-[#b45309] p-4 text-white shadow-[0_10px_28px_rgba(127,29,29,0.28)]">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-300/20 text-amber-200">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-200">
                Emergency Message · Live on Front Page
              </p>
              <p className="mt-0.5 text-xs sm:text-sm font-bold leading-snug text-white break-words">
                {emergencyMsg.trim()}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={stoppingEmergency}
            onClick={() => void stopEmergencyNotice()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-extrabold text-[#7f1d1d] shadow-sm transition hover:bg-amber-50 active:scale-95 disabled:opacity-60"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span>{stoppingEmergency ? 'Hiding…' : 'Stop / Hide'}</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Column 1: Card Payments Money Received */}
        <div className="rounded-2xl bg-gradient-to-br from-[#022B3A] to-[#1F7A8C] p-4 text-white shadow-[0_10px_24px_rgba(2,43,58,0.2)]">
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
              <TrendingUp className="h-4 w-4 text-[#BFDBF7]" />
            </span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-[#E1E5F2]">Card</span>
          </div>
          <p className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">{formatLkr(data.todayMoney)}</p>
          <p className="text-[11px] font-semibold text-[#BFDBF7]">Money received (card)</p>
          <p className="mt-0.5 text-[10px] text-[#E1E5F2]/85">{formatLkr(data.monthMoney)} this month</p>
        </div>

        {/* Column 2: Booking Charge (Rs. 50 per booking) */}
        <button
          type="button"
          onClick={() => onOpenTab('charges')}
          className="rounded-2xl bg-gradient-to-br from-[#1F7A8C] to-[#022B3A] p-4 text-left text-white shadow-[0_10px_24px_rgba(31,122,140,0.22)] transition hover:brightness-105 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
              <Wallet className="h-4 w-4 text-[#BFDBF7]" />
            </span>
            <ArrowRight className="h-4 w-4 text-[#BFDBF7]" />
          </div>
          <p className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">{formatLkr(data.todayBookingCharge)}</p>
          <p className="text-[11px] font-semibold text-[#BFDBF7]">Booking charge today</p>
          <p className="mt-0.5 text-[10px] text-[#E1E5F2]/85">
            {formatLkr(data.monthBookingCharge)} this month ({data.monthBookingsCount} bk) · Tap to view
          </p>
        </button>

        {/* Column 3: Bookings Today */}
        <button
          type="button"
          onClick={() => onOpenTab('bookings')}
          className="rounded-2xl border border-[#BFDBF7] bg-white p-4 text-left text-[#022B3A] shadow-[0_8px_22px_rgba(2,43,58,0.08)] transition hover:bg-[#E1E5F2]/40 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#BFDBF7]/60">
              <Ticket className="h-4 w-4 text-[#022B3A]" />
            </span>
            <ArrowRight className="h-4 w-4 text-[#1F7A8C]" />
          </div>
          <p className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">{data.todaysBookings}</p>
          <p className="text-[11px] font-semibold text-[#1F7A8C]">Bookings today</p>
          <p className="mt-0.5 text-[10px] text-[#022B3A]/60">Tap to open bookings</p>
        </button>

        {/* Column 4: Upcoming / Today's Trips */}
        <button
          type="button"
          onClick={() => onOpenTab('trips')}
          className="rounded-2xl border border-[#BFDBF7] bg-[#BFDBF7]/45 p-4 text-left text-[#022B3A] shadow-[0_8px_22px_rgba(2,43,58,0.08)] transition hover:bg-[#BFDBF7]/65 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white">
              <CalendarClock className="h-4 w-4 text-[#1F7A8C]" />
            </span>
            <ArrowRight className="h-4 w-4 text-[#022B3A]" />
          </div>
          <p className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">
            {data.todayTrips.length > 0 ? data.todayTrips.length : data.upcoming.length}
          </p>
          <p className="text-[11px] font-semibold text-[#1F7A8C]">
            {data.todayTrips.length > 0 ? "Today's trips" : 'Upcoming trips'}
          </p>
          <p className="mt-0.5 text-[10px] text-[#022B3A]/65">See trips &amp; seat counts</p>
        </button>
      </div>

      {/* Minimal One-Tap Owner Actions */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          disabled={exportingPdf}
          onClick={() => onExportPdf?.()}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] px-3 py-3 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110 active:scale-[0.97] disabled:opacity-60"
        >
          <FileDown className="h-4 w-4 shrink-0 text-[#BFDBF7]" />
          <span className="truncate">{exportingPdf ? 'Exporting…' : 'Export PDF'}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenTab('bookings')}
          className="flex items-center justify-center gap-2 rounded-2xl border border-[#BFDBF7] bg-white px-3 py-3 text-xs font-extrabold text-[#022B3A] shadow-2xs transition hover:bg-[#E1E5F2]/60 active:scale-[0.97]"
        >
          <Ticket className="h-4 w-4 shrink-0 text-[#1F7A8C]" />
          <span className="truncate">Bookings</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenTab('buses')}
          className="flex items-center justify-center gap-2 rounded-2xl border border-[#BFDBF7] bg-white px-3 py-3 text-xs font-extrabold text-[#022B3A] shadow-2xs transition hover:bg-[#E1E5F2]/60 active:scale-[0.97]"
        >
          <Bus className="h-4 w-4 shrink-0 text-[#1F7A8C]" />
          <span className="truncate">Buses On/Off</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-slate-800">
              {data.todayTrips.length > 0 ? "Today's trips" : 'Next trips'}
            </h3>
            <button type="button" onClick={() => onOpenTab('trips')} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1F3A] hover:underline">
              All trips <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {tripsToShow.length === 0 ? (
            <MEmpty icon={<CalendarClock className="h-7 w-7" />} title="No upcoming trips" text="Scheduled trips will appear here." />
          ) : (
            <div className="space-y-2.5">
              {tripsToShow.map((t) => {
                const stats = data.seatMap.get(t.id) || { booked: 0, total: 0, remaining: 0 };
                const departed = new Date(t.departure_time).getTime() < Date.now();
                const pct = stats.total > 0 ? Math.round((stats.booked / stats.total) * 100) : 0;
                const tone = stats.remaining === 0 ? 'red' : stats.remaining < 10 ? 'amber' : 'green';
                const seatText = stats.remaining === 0 ? 'Full' : `${stats.remaining} left`;
                const seatCls =
                  tone === 'red'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : tone === 'amber'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700';
                const barCls = tone === 'red' ? 'bg-red-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-emerald-500';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTripId(t.id)}
                    className={`${mCard} block w-full text-left transition active:scale-[0.99]`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-extrabold text-slate-900">
                            {t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip'}
                          </p>
                          {departed && (
                            <span className="inline-flex shrink-0 items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              Departed
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {formatColomboDate(t.departure_time)} · {formatColomboTime(t.departure_time)}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                          <Bus className="h-3.5 w-3.5" />
                          {t.buses?.registration_number || 'Bus'} · {t.buses?.name || '—'}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-xl border px-2.5 py-1 text-center text-xs font-extrabold ${seatCls}`}>
                        {seatText}
                      </span>
                    </div>
                    <div className="mt-2.5">
                      <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500">
                        <span>{stats.booked} seats booked</span>
                        <span>{stats.total} seats available to sell</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${barCls}`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-slate-800">Latest bookings</h3>
            <button type="button" onClick={() => onOpenTab('bookings')} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1F3A] hover:underline">
              See all <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {data.recentBookings.length === 0 ? (
            <MEmpty icon={<Users className="h-7 w-7" />} title="No bookings yet" />
          ) : (
            <div className="space-y-2">
              {data.recentBookings.map((b) => {
                const seats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed').map((s) => s.seat_number);
                const paid = (b.payments || []).some((p) => p.status === 'verified');
                const statusTone =
                  b.status === 'confirmed' ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : b.status === 'cancelled' ? 'text-red-700 bg-red-50 border-red-200' : 'text-slate-600 bg-slate-100 border-slate-200';
                const statusLabel = b.status === 'confirmed' ? 'Confirmed' : b.status === 'cancelled' ? 'Cancelled' : b.status === 'expired' ? 'Expired' : b.status;
                return (
                  <div key={b.id} className={`${mCard} p-3`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-slate-900">{b.customer_name || 'Passenger'}</p>
                        <p className="truncate text-[11px] text-slate-500">{b.customer_phone || '—'}</p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                          {b.trips?.departure_time ? ` · ${formatColomboDate(b.trips.departure_time)} ${formatColomboTime(b.trips.departure_time)}` : ''}
                        </p>
                        {seats.length > 0 && <p className="mt-0.5 text-[11px] text-slate-400">Seats {seats.join(', ')}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-xs font-extrabold text-slate-900">{formatLkr(b.total_amount_lkr)}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${statusTone}`}>{statusLabel}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${paid ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                          {paid ? 'Paid' : 'Not paid'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Sheet
        open={Boolean(selectedTrip)}
        onClose={() => setSelectedTripId(null)}
        title={selectedTrip?.routes ? `${selectedTrip.routes.origin} → ${selectedTrip.routes.destination}` : 'Trip'}
        subtitle={
          selectedTrip
            ? `${formatColomboDate(selectedTrip.departure_time)} · ${formatColomboTime(selectedTrip.departure_time)}`
            : undefined
        }
      >
        {selectedTrip && tripSeatInfo && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tripStatusMeta(selectedTrip.status).cls}`}
              >
                {tripStatusMeta(selectedTrip.status).label}
              </span>
              <MBadge tone="slate">{selectedTrip.buses?.bus_type || 'Bus'}</MBadge>
              <MBadge
                tone={
                  tripSeatInfo.remaining <= 0 ? 'red' : tripSeatInfo.remaining < 10 ? 'amber' : 'green'
                }
              >
                {tripSeatInfo.remaining <= 0 ? 'Full' : `${tripSeatInfo.remaining} seats left`}
              </MBadge>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <TripInfo
                label="Departs"
                value={formatColomboTime(selectedTrip.departure_time)}
                sub={`${selectedTrip.routes?.origin || '—'} · ${formatColomboDate(selectedTrip.departure_time)}`}
              />
              <TripInfo
                label="Arrives"
                value={selectedTrip.arrival_time ? formatColomboTime(selectedTrip.arrival_time) : '—'}
                sub={
                  selectedTrip.arrival_time
                    ? `${selectedTrip.routes?.destination || '—'} · ${formatColomboDate(selectedTrip.arrival_time)}`
                    : 'Scheduled'
                }
              />
              <TripInfo
                label="Journey"
                value={
                  selectedTrip.routes?.estimated_duration_mins
                    ? formatDuration(selectedTrip.routes.estimated_duration_mins)
                    : '—'
                }
                sub={selectedTrip.routes?.distance_km ? `${selectedTrip.routes.distance_km} km` : 'Intercity'}
              />
              <TripInfo
                label="Fare per seat"
                value={formatLkr(selectedTrip.price_lkr)}
                sub={`+ ${formatLkr(selectedTrip.service_fee_lkr)} service fee`}
              />
              <TripInfo
                label="Bus"
                value={selectedTrip.buses?.registration_number || '—'}
                sub={`${selectedTrip.buses?.name || 'Bus'}${selectedTrip.buses?.bus_type ? ` · ${selectedTrip.buses.bus_type}` : ''}`}
              />
              <TripInfo
                label="Seats"
                value={`${tripSeatInfo.remaining} of ${tripSeatInfo.capacity} left`}
                sub={`${tripSeatInfo.confirmed} booked · ${tripSeatInfo.held} held · ${tripSeatInfo.blocked} blocked`}
              />
            </div>

            {selectedTrip.buses?.amenities && selectedTrip.buses.amenities.length > 0 && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Onboard</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedTrip.buses.amenities.map((a) => (
                    <span
                      key={a}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                    >
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedTrip.buses?.layout_config && (
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Live Seat Map
                </p>
                <AdminSeatMap
                  layout={selectedTrip.buses.layout_config}
                  seats={selectedTripSeatMap}
                  showLegend
                />
              </div>
            )}

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Waiting List ({tripWaitlist.length})
              </p>
              {loadingWaitlist ? (
                <div className="mt-1.5 h-10 animate-pulse rounded-xl bg-slate-100" />
              ) : tripWaitlist.length === 0 ? (
                <div className="mt-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-center text-xs text-slate-500">
                  No passengers waiting for this trip.
                </div>
              ) : (
                <div className="mt-1.5 space-y-1.5">
                  {tripWaitlist.map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-800">
                          #{w.queue_position} · {w.customer_name}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          <a href={`tel:${w.customer_phone}`} className="font-semibold underline">
                            {w.customer_phone}
                          </a>{' '}
                          · Needs {w.seats_needed} {w.seats_needed === 1 ? 'seat' : 'seats'}
                        </p>
                      </div>
                      <MBadge tone={w.status === 'offered' ? 'green' : 'amber'}>
                        {w.status === 'offered' ? 'Offered (15m)' : 'Waiting'}
                      </MBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Passengers on this trip ({tripBookings.length} booking{tripBookings.length === 1 ? '' : 's'})
              </p>
              {tripBookings.length === 0 ? (
                <div className="mt-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  No bookings for this trip yet.
                </div>
              ) : (
                <div className="mt-1.5 space-y-1.5">
                  {tripBookings.map((b) => {
                    const seats = (b.seat_reservations || [])
                      .filter((s) => s.status === 'confirmed' || s.status === 'held')
                      .map((s) => s.seat_number);
                    const paid = (b.payments || []).some((p) => p.status === 'verified');
                    return (
                      <div
                        key={b.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-800">{b.customer_name || 'Passenger'}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {b.customer_phone || '—'} · {b.booking_ref}
                          </p>
                          {seats.length > 0 && (
                            <p className="mt-0.5 text-[11px] text-slate-400">Seats {seats.join(', ')}</p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="font-extrabold text-slate-900">{formatLkr(b.total_amount_lkr)}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                              paid
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {paid ? 'Paid' : 'Not paid'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
