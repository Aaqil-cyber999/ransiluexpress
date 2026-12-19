import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Percent, Route as RouteIcon, Ticket, TrendingUp, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLkr } from '../lib/format';
import { BarChart } from '../admin/adminUi';
import { MEmpty, MError, MRefresh, MSkeleton, mCard } from './OwnerUi';

interface StatPayment {
  id: string;
  provider: string;
  amount_lkr: number;
  status: string;
  verified_at: string | null;
  created_at: string;
}

interface StatBooking {
  id: string;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trip_id: string;
  seat_reservations: Array<{ seat_number: string; status: string }> | null;
}

interface StatTrip {
  id: string;
  departure_time: string;
  status: string;
  blocked_seats: string[] | null;
  routes: { origin: string; destination: string } | null;
  buses: { total_seats: number } | null;
}

function colomboDay(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function shortLkr(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function methodGroup(provider: string): string {
  const p = (provider || '').toLowerCase();
  if (p === 'cash') return 'Cash';
  if (p === 'card' || p === 'online') return 'Online / Card';
  if (p === 'bank_transfer' || p === 'bank') return 'Bank transfer';
  return 'Other';
}

export function OwnerStats() {
  const [payments, setPayments] = useState<StatPayment[]>([]);
  const [bookings, setBookings] = useState<StatBooking[]>([]);
  const [trips, setTrips] = useState<StatTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const [payRes, bookRes, tripRes] = await Promise.all([
      supabase.from('payments').select('id, provider, amount_lkr, status, verified_at, created_at').limit(3000),
      supabase
        .from('bookings')
        .select('id, status, total_amount_lkr, created_at, trip_id, seat_reservations(seat_number, status)')
        .order('created_at', { ascending: false })
        .limit(1500),
      supabase
        .from('trips')
        .select('id, departure_time, status, blocked_seats, routes(origin, destination), buses(total_seats)')
        .order('departure_time', { ascending: true })
        .limit(600),
    ]);
    if (payRes.error) setError(payRes.error.message);
    else setPayments((payRes.data || []) as StatPayment[]);
    if (bookRes.error) setError(bookRes.error.message);
    else setBookings((bookRes.data || []) as unknown as StatBooking[]);
    if (tripRes.data) setTrips(tripRes.data as unknown as StatTrip[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('mobile-admin-stats')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const data = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const month = today.slice(0, 7);
    const dayMs = 86400000;
    const startToday = new Date(`${today}T00:00:00+05:30`).getTime();
    const start7 = startToday - 6 * dayMs;
    const start30 = startToday - 29 * dayMs;

    let todayRev = 0;
    let rev7 = 0;
    let rev30 = 0;
    let monthRev = 0;
    let totalRev = 0;

    const dailyKeys: string[] = [];
    for (let i = 6; i >= 0; i--) dailyKeys.push(colomboDay(new Date(Date.now() - i * dayMs).toISOString()));
    const dailyMap = new Map<string, number>(dailyKeys.map((k) => [k, 0]));

    const methodMap = new Map<string, number>();

    for (const p of payments) {
      if (p.status !== 'verified') continue;
      const t = new Date(p.verified_at || p.created_at).getTime();
      const amt = p.amount_lkr || 0;
      totalRev += amt;
      if (t >= startToday) todayRev += amt;
      if (t >= start7) rev7 += amt;
      if (t >= start30) rev30 += amt;
      if (colomboDay(p.verified_at || p.created_at).slice(0, 7) === month) monthRev += amt;
      const key = colomboDay(p.verified_at || p.created_at);
      if (dailyMap.has(key)) dailyMap.set(key, (dailyMap.get(key) || 0) + amt);
      const g = methodGroup(p.provider);
      methodMap.set(g, (methodMap.get(g) || 0) + amt);
    }

    const dailyChart = dailyKeys.map((k) => ({ label: k.slice(8), value: dailyMap.get(k) || 0, sub: k }));

    const tripById = new Map(trips.map((t) => [t.id, t]));
    let ticketsSold = 0;
    let cancelled = 0;
    const routeMap = new Map<string, number>();
    const seatsByTrip = new Map<string, number>();
    for (const b of bookings) {
      if (b.status === 'cancelled') {
        cancelled += 1;
        continue;
      }
      if (b.status !== 'confirmed') continue;
      const seats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed').length;
      ticketsSold += seats;
      seatsByTrip.set(b.trip_id, (seatsByTrip.get(b.trip_id) || 0) + seats);
      const trip = tripById.get(b.trip_id);
      if (trip?.routes) {
        const label = `${trip.routes.origin} → ${trip.routes.destination}`;
        routeMap.set(label, (routeMap.get(label) || 0) + seats);
      }
    }
    const topRoutes = Array.from(routeMap.entries())
      .map(([label, tickets]) => ({ label, tickets }))
      .sort((a, b) => b.tickets - a.tickets)
      .slice(0, 5);

    const now = Date.now();
    let capacity = 0;
    let occupied = 0;
    for (const t of trips) {
      if (t.status === 'cancelled') continue;
      if (new Date(t.departure_time).getTime() < now) continue;
      const blocked = (t.blocked_seats || []).length;
      const total = Math.max(0, (t.buses?.total_seats || 0) - blocked);
      capacity += total;
      occupied += Math.min(total, seatsByTrip.get(t.id) || 0);
    }
    const occupancy = capacity > 0 ? Math.round((occupied / capacity) * 1000) / 10 : 0;

    const methods = Array.from(methodMap.entries())
      .map(([method, amount]) => ({ method, amount, pct: totalRev > 0 ? Math.round((amount / totalRev) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount);

    return { todayRev, rev7, rev30, monthRev, totalRev, dailyChart, ticketsSold, cancelled, topRoutes, occupancy, capacity, occupied, methods };
  }, [payments, bookings, trips]);

  if (loading) {
    return <MSkeleton />;
  }

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-900">Statistics</h2>
          <p className="text-[11px] text-slate-500">Verified payments, tickets and occupancy at a glance.</p>
        </div>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <MError message={error} />

      <div className={mCard}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Revenue · today</p>
            <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">{formatLkr(data.todayRev)}</p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <TrendingUp className="h-5 w-5" />
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">7 days</p>
            <p className="text-sm font-extrabold text-slate-800">{formatLkr(data.rev7)}</p>
          </div>
          <div className="border-x border-slate-100">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">30 days</p>
            <p className="text-sm font-extrabold text-slate-800">{formatLkr(data.rev30)}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">This month</p>
            <p className="text-sm font-extrabold text-slate-800">{formatLkr(data.monthRev)}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <div className={mCard}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><Ticket className="h-4 w-4" /></span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{data.ticketsSold}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Tickets sold</p>
        </div>
        <div className={mCard}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-50 text-purple-600"><Percent className="h-4 w-4" /></span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{data.occupancy}%</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Occupancy</p>
        </div>
        <div className={mCard}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600"><XCircle className="h-4 w-4" /></span>
          <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">{data.cancelled}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Cancelled</p>
        </div>
      </div>

      <div className={mCard}>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-[13px] font-bold text-slate-800">Daily revenue</p>
            <p className="text-[10px] text-slate-400">Verified payments · last 7 days</p>
          </div>
          <BarChart3 className="h-4 w-4 text-slate-400" />
        </div>
        <BarChart data={data.dailyChart} color="#059669" height={130} formatValue={(v) => `LKR ${shortLkr(v)}`} />
      </div>

      <div className="grid gap-3.5 lg:grid-cols-2">
        <div className={mCard}>
          <p className="mb-2 text-[13px] font-bold text-slate-800">Most popular routes</p>
          {data.topRoutes.length === 0 ? (
            <MEmpty icon={<RouteIcon className="h-7 w-7" />} title="No route data yet" />
          ) : (
            <div className="space-y-2.5">
              {data.topRoutes.map((r, i) => {
                const max = Math.max(1, data.topRoutes[0].tickets);
                return (
                  <div key={r.label}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="truncate pr-2 font-semibold text-slate-700">
                        <span className="mr-1.5 text-slate-400">{i + 1}.</span>{r.label}
                      </span>
                      <span className="shrink-0 font-bold text-slate-800">{r.tickets} tickets</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#0B1F3A]" style={{ width: `${Math.round((r.tickets / max) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className={mCard}>
          <p className="mb-2 text-[13px] font-bold text-slate-800">Payment methods</p>
          {data.methods.length === 0 ? (
            <MEmpty title="No verified payments yet" />
          ) : (
            <div className="space-y-2.5">
              {data.methods.map((m) => (
                <div key={m.method}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{m.method}</span>
                    <span className="font-bold text-slate-800">{formatLkr(m.amount)} · {m.pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#FBBF24]" style={{ width: `${Math.min(100, m.pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="px-1 text-center text-[10px] text-slate-400">
        Occupancy is based on {data.occupied} of {data.capacity} seats on upcoming trips.
      </p>
    </div>
  );
}
