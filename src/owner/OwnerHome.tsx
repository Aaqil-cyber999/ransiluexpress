import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bus,
  CalendarClock,
  CalendarDays,
  Clock,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import { MEmpty, MError, MRefresh, MSkeleton, mCard } from './OwnerUi';

type OwnerTab = 'home' | 'bookings' | 'trips' | 'payments' | 'stats' | 'more' | 'buses';

interface HomeTrip {
  id: string;
  departure_time: string;
  status: string;
  blocked_seats: string[] | null;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string; total_seats: number; bus_type: string | null } | null;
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

export function OwnerHome({ onOpenTab }: { onOpenTab: (tab: OwnerTab) => void }) {
  const [trips, setTrips] = useState<HomeTrip[]>([]);
  const [bookings, setBookings] = useState<HomeBooking[]>([]);
  const [payments, setPayments] = useState<HomePayment[]>([]);
  const [seatRes, setSeatRes] = useState<SeatResRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const [tripRes, bookRes, payRes] = await Promise.all([
      supabase
        .from('trips')
        .select('id, departure_time, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, bus_type)')
        .gte('departure_time', new Date(Date.now() - 3 * 3600 * 1000).toISOString())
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
      const rows = (tripRes.data || []) as unknown as HomeTrip[];
      setTrips(rows);
      const ids = rows.map((t) => t.id);
      if (ids.length > 0) {
        const { data: resData } = await supabase
          .from('seat_reservations')
          .select('trip_id, seat_number, status, expires_at')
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
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('owner-home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const data = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const month = today.slice(0, 7);
    const now = Date.now();

    let todayMoney = 0;
    let monthMoney = 0;
    for (const p of payments) {
      const amt = p.amount_lkr || 0;
      const day = colomboDay(p.verified_at || p.created_at);
      if (day === today) todayMoney += amt;
      if (day.slice(0, 7) === month) monthMoney += amt;
    }

    const todaysBookings = bookings.filter((b) => colomboDay(b.created_at) === today && b.status !== 'cancelled');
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
      todaysBookings: todaysBookings.length,
      unpaidCount: unpaid.length,
      unpaidAmount,
      seatMap,
      upcoming,
      todayTrips,
      recentBookings,
    };
  }, [trips, bookings, payments, seatRes]);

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

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className={mCard}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <TrendingUp className="h-4 w-4" />
          </span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{formatLkr(data.todayMoney)}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Money received today</p>
          <p className="mt-0.5 text-[10px] text-slate-400">{formatLkr(data.monthMoney)} this month</p>
        </div>
        <div className={mCard}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Ticket className="h-4 w-4" />
          </span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{data.todaysBookings}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Bookings today</p>
          <button type="button" onClick={() => onOpenTab('bookings')} className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#0B1F3A] hover:underline">
            View bookings <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className={mCard}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Wallet className="h-4 w-4" />
          </span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{formatLkr(data.unpaidAmount)}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Still to be paid</p>
          <button type="button" onClick={() => onOpenTab('payments')} className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#0B1F3A] hover:underline">
            {data.unpaidCount} unpaid booking{data.unpaidCount === 1 ? '' : 's'} <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className={mCard}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
            <CalendarClock className="h-4 w-4" />
          </span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">
            {data.todayTrips.length > 0 ? data.todayTrips.length : data.upcoming.length}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {data.todayTrips.length > 0 ? "Today's trips" : 'Upcoming trips'}
          </p>
          <button type="button" onClick={() => onOpenTab('trips')} className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#0B1F3A] hover:underline">
            See trips & seats <ArrowRight className="h-3 w-3" />
          </button>
        </div>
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
                const pct = stats.total > 0 ? Math.round((stats.booked / stats.total) * 100) : 0;
                const tone = stats.remaining === 0 ? 'red' : stats.remaining <= 5 ? 'amber' : 'green';
                const seatText = stats.remaining === 0 ? 'Full' : `${stats.remaining} left`;
                const seatCls =
                  tone === 'red'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : tone === 'amber'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700';
                const barCls = tone === 'red' ? 'bg-red-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-emerald-500';
                return (
                  <div key={t.id} className={mCard}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-slate-900">
                          {t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip'}
                        </p>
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
                  </div>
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
    </div>
  );
}
