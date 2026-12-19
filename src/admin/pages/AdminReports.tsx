import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Download, Printer, BarChart3, TrendingUp, Ticket, Percent, XCircle, Route as RouteIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import {
  downloadCsv,
  escapeHtml,
  formatDateTime,
  paymentStatusMeta,
  printHtml,
} from '../adminUtils';
import {
  BarChart,
  Card,
  EmptyState,
  ErrorBanner,
  Pill,
  StatCard,
  btnSecondary,
  selectCls,
} from '../adminUi';

interface ReportBooking {
  id: string;
  booking_ref: string;
  status: string;
  trip_id: string;
  total_amount_lkr: number;
  created_at: string;
  cancelled_at: string | null;
  seat_reservations: Array<{ seat_number: string; status: string; price_lkr: number }> | null;
}

interface ReportPayment {
  id: string;
  booking_id: string;
  provider: string;
  amount_lkr: number;
  status: string;
  verified_at: string | null;
  created_at: string;
}

interface ReportTrip {
  id: string;
  departure_time: string;
  status: string;
  price_lkr: number;
  blocked_seats: string[] | null;
  route_id: string;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string; total_seats: number } | null;
}

type RangeId = 'today' | '7d' | '30d' | 'month' | 'all';

const RANGE_LABELS: Record<RangeId, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  month: 'This month',
  all: 'All time',
};

function colomboDateKey(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function todayKey(): string {
  return colomboDateKey(new Date().toISOString());
}

function rangeStartMs(range: RangeId): number | null {
  if (range === 'all') return null;
  const today = todayKey();
  if (range === 'today') return new Date(`${today}T00:00:00+05:30`).getTime();
  if (range === 'month') return new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`).getTime();
  const days = range === '7d' ? 7 : 30;
  return new Date(`${today}T00:00:00+05:30`).getTime() - (days - 1) * 86400000;
}

function methodGroup(provider: string | null | undefined): 'Cash' | 'Online / Card' | 'Bank transfer' | 'Other' {
  const p = (provider || '').toLowerCase();
  if (p === 'cash') return 'Cash';
  if (p === 'card' || p === 'online') return 'Online / Card';
  if (p === 'bank_transfer' || p === 'bank') return 'Bank transfer';
  return 'Other';
}

function shortLkr(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function AdminReports({ profile }: { profile: UserProfile }) {
  void profile;
  const [bookings, setBookings] = useState<ReportBooking[]>([]);
  const [payments, setPayments] = useState<ReportPayment[]>([]);
  const [trips, setTrips] = useState<ReportTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<RangeId>('30d');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [bookRes, payRes, tripRes] = await Promise.all([
      supabase
        .from('bookings')
        .select('id, booking_ref, status, trip_id, total_amount_lkr, created_at, cancelled_at, seat_reservations(seat_number, status, price_lkr)')
        .order('created_at', { ascending: false })
        .limit(2000),
      supabase
        .from('payments')
        .select('id, booking_id, provider, amount_lkr, status, verified_at, created_at')
        .limit(3000),
      supabase
        .from('trips')
        .select('id, departure_time, status, price_lkr, blocked_seats, route_id, routes(origin, destination), buses(name, registration_number, total_seats)')
        .order('departure_time', { ascending: false })
        .limit(600),
    ]);
    if (bookRes.error) setError(bookRes.error.message);
    else setBookings((bookRes.data || []) as unknown as ReportBooking[]);
    if (payRes.data) setPayments(payRes.data as ReportPayment[]);
    if (tripRes.data) setTrips(tripRes.data as unknown as ReportTrip[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const data = useMemo(() => {
    const start = rangeStartMs(range);
    const inRange = (iso: string | null | undefined) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return start === null || t >= start;
    };

    const rangeBookings = bookings.filter((b) => inRange(b.created_at));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));
    const tripById = new Map(trips.map((t) => [t.id, t]));

    const verifiedRange = payments.filter((p) => p.status === 'verified' && inRange(p.verified_at || p.created_at));
    const rangeRevenue = verifiedRange.reduce((s, p) => s + p.amount_lkr, 0);

    // Tickets sold = confirmed seat reservations on bookings created in range
    let ticketsSold = 0;
    for (const b of rangeBookings) {
      if (b.status === 'confirmed') {
        ticketsSold += (b.seat_reservations || []).filter((s) => s.status === 'confirmed').length;
      }
    }
    const cancelledBookings = rangeBookings.filter((b) => b.status === 'cancelled');
    const cancelledValue = cancelledBookings.reduce((s, b) => s + b.total_amount_lkr, 0);

    // Daily revenue chart: last 14 days, all time data
    const dailyMap = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      dailyMap.set(colomboDateKey(d.toISOString()), 0);
    }
    for (const p of payments) {
      if (p.status !== 'verified') continue;
      const key = colomboDateKey(p.verified_at || p.created_at);
      if (dailyMap.has(key)) dailyMap.set(key, (dailyMap.get(key) || 0) + p.amount_lkr);
    }
    const dailyChart = Array.from(dailyMap.entries()).map(([date, revenue]) => ({ label: date.slice(8), value: revenue, sub: date }));

    // Monthly revenue chart: last 6 months labels
    const monthlyMap = new Map<string, number>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, 0);
    }
    for (const p of payments) {
      if (p.status !== 'verified') continue;
      const key = colomboDateKey(p.verified_at || p.created_at).slice(0, 7);
      if (monthlyMap.has(key)) monthlyMap.set(key, (monthlyMap.get(key) || 0) + p.amount_lkr);
    }
    const monthlyChart = Array.from(monthlyMap.entries()).map(([month, revenue]) => ({
      label: month.slice(5) + '/' + month.slice(2, 4),
      value: revenue,
      sub: month,
    }));
    const monthlyRows = Array.from(monthlyMap.entries())
      .filter(([, v]) => v > 0)
      .map(([month, revenue]) => ({ month, revenue }))
      .reverse();

    // Revenue & tickets per trip (range verified payments)
    const tripStats = new Map<string, { revenue: number; tickets: number }>();
    for (const b of rangeBookings) {
      if (b.status !== 'confirmed') continue;
      const seats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed').length;
      const cur = tripStats.get(b.trip_id) || { revenue: 0, tickets: 0 };
      cur.tickets += seats;
      tripStats.set(b.trip_id, cur);
    }
    for (const p of verifiedRange) {
      const b = bookingById.get(p.booking_id);
      if (!b) continue;
      const cur = tripStats.get(b.trip_id) || { revenue: 0, tickets: 0 };
      cur.revenue += p.amount_lkr;
      tripStats.set(b.trip_id, cur);
    }
    const tripRows = Array.from(tripStats.entries())
      .map(([tripId, st]) => {
        const t = tripById.get(tripId);
        return {
          tripId,
          label: t ? `${t.routes?.origin} → ${t.routes?.destination}` : 'Unknown trip',
          sub: t ? `${formatDateTime(t.departure_time)} · ${t.buses?.registration_number || ''}` : '',
          revenue: st.revenue,
          tickets: st.tickets,
        };
      })
      .sort((a, b) => b.revenue - a.revenue || b.tickets - a.tickets)
      .slice(0, 12);

    // Most popular routes (range confirmed tickets)
    const routeMap = new Map<string, { label: string; tickets: number; revenue: number }>();
    for (const b of rangeBookings) {
      if (b.status !== 'confirmed') continue;
      const t = tripById.get(b.trip_id);
      if (!t) continue;
      const label = `${t.routes?.origin || '?'} → ${t.routes?.destination || '?'}`;
      const seats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed').length;
      const cur = routeMap.get(label) || { label, tickets: 0, revenue: 0 };
      cur.tickets += seats;
      cur.revenue += b.total_amount_lkr;
      routeMap.set(label, cur);
    }
    const routeRows = Array.from(routeMap.values()).sort((a, b) => b.tickets - a.tickets || b.revenue - a.revenue).slice(0, 10);

    // Seat occupancy % across trips departing in range
    let capacity = 0;
    let occupied = 0;
    const confirmedSeatsByTrip = new Map<string, number>();
    for (const b of bookings) {
      if (b.status !== 'confirmed') continue;
      const c = (b.seat_reservations || []).filter((s) => s.status === 'confirmed').length;
      confirmedSeatsByTrip.set(b.trip_id, (confirmedSeatsByTrip.get(b.trip_id) || 0) + c);
    }
    for (const t of trips) {
      if (!inRange(t.departure_time)) continue;
      if (t.status === 'cancelled') continue;
      const blocked = (t.blocked_seats || []).length;
      const total = Math.max(0, (t.buses?.total_seats || 0) - blocked);
      capacity += total;
      occupied += Math.min(total, confirmedSeatsByTrip.get(t.id) || 0);
    }
    const occupancyPct = capacity > 0 ? Math.round((occupied / capacity) * 1000) / 10 : 0;

    // Payment method breakdown (range verified)
    const methodMap = new Map<string, { count: number; amount: number }>();
    for (const p of verifiedRange) {
      const g = methodGroup(p.provider);
      const cur = methodMap.get(g) || { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += p.amount_lkr;
      methodMap.set(g, cur);
    }
    const methodRows = Array.from(methodMap.entries())
      .map(([method, v]) => ({ method, count: v.count, amount: v.amount, pct: rangeRevenue > 0 ? Math.round((v.amount / rangeRevenue) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount);

    const refunded = payments.filter((p) => p.status === 'refunded' && inRange(p.verified_at || p.created_at));
    const refundedAmount = refunded.reduce((s, p) => s + p.amount_lkr, 0);

    return {
      rangeBookings,
      rangeRevenue,
      ticketsSold,
      cancelledBookings,
      cancelledValue,
      dailyChart,
      monthlyChart,
      monthlyRows,
      tripRows,
      routeRows,
      occupancyPct,
      occupied,
      capacity,
      methodRows,
      refundedAmount,
      refundedCount: refunded.length,
    };
  }, [bookings, payments, trips, range]);

  const exportCsv = () => {
    const d = data;
    const rows: Array<Array<string | number | null | undefined>> = [
      ['Ransilu Express — Reports & Analytics', `Range: ${RANGE_LABELS[range]}`, `Generated: ${todayKey()}`],
      [],
      ['Summary'],
      ['Metric', 'Value'],
      ['Total revenue (verified)', d.rangeRevenue],
      ['Tickets sold (confirmed seats)', d.ticketsSold],
      ['Cancelled bookings', d.cancelledBookings.length],
      ['Cancelled booking value', d.cancelledValue],
      ['Seat occupancy %', d.occupancyPct],
      ['Refunded amount', d.refundedAmount],
      [],
      ['Monthly revenue'],
      ['Month', 'Revenue LKR'],
      ...d.monthlyRows.map((m) => [m.month, m.revenue]),
      [],
      ['Revenue per trip'],
      ['Trip', 'Details', 'Tickets', 'Revenue LKR'],
      ...d.tripRows.map((t) => [t.label, t.sub, t.tickets, t.revenue]),
      [],
      ['Most popular routes'],
      ['Route', 'Tickets', 'Booking value LKR'],
      ...d.routeRows.map((r) => [r.label, r.tickets, r.revenue]),
      [],
      ['Payment method breakdown'],
      ['Method', 'Payments', 'Amount LKR', 'Share %'],
      ...d.methodRows.map((m) => [m.method, m.count, m.amount, m.pct]),
    ];
    downloadCsv(`ransilu-report-${range}-${todayKey()}.csv`, rows);
  };

  const exportPdf = () => {
    const d = data;
    const body = `
      <h1>Ransilu Express — Reports &amp; Analytics</h1>
      <p class="muted">Range: ${escapeHtml(RANGE_LABELS[range])} · Generated ${escapeHtml(todayKey())}</p>
      <h2>Summary</h2>
      <table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>
        <tr><td>Total revenue (verified payments)</td><td>${escapeHtml(formatLkr(d.rangeRevenue))}</td></tr>
        <tr><td>Tickets sold (confirmed seats)</td><td>${d.ticketsSold}</td></tr>
        <tr><td>Bookings created</td><td>${d.rangeBookings.length}</td></tr>
        <tr><td>Cancelled bookings</td><td>${d.cancelledBookings.length} (${escapeHtml(formatLkr(d.cancelledValue))})</td></tr>
        <tr><td>Seat occupancy</td><td>${d.occupancyPct}% (${d.occupied}/${d.capacity} seats)</td></tr>
        <tr><td>Refunds</td><td>${d.refundedCount} · ${escapeHtml(formatLkr(d.refundedAmount))}</td></tr>
      </tbody></table>
      <h2>Monthly revenue</h2>
      <table><thead><tr><th>Month</th><th>Revenue</th></tr></thead><tbody>
        ${d.monthlyRows.map((m) => `<tr><td>${escapeHtml(m.month)}</td><td>${escapeHtml(formatLkr(m.revenue))}</td></tr>`).join('') || '<tr><td colspan="2">No data</td></tr>'}
      </tbody></table>
      <h2>Revenue per trip</h2>
      <table><thead><tr><th>Trip</th><th>Details</th><th>Tickets</th><th>Revenue</th></tr></thead><tbody>
        ${d.tripRows.map((t) => `<tr><td>${escapeHtml(t.label)}</td><td>${escapeHtml(t.sub)}</td><td>${t.tickets}</td><td>${escapeHtml(formatLkr(t.revenue))}</td></tr>`).join('') || '<tr><td colspan="4">No data</td></tr>'}
      </tbody></table>
      <h2>Most popular routes</h2>
      <table><thead><tr><th>Route</th><th>Tickets</th><th>Booking value</th></tr></thead><tbody>
        ${d.routeRows.map((r) => `<tr><td>${escapeHtml(r.label)}</td><td>${r.tickets}</td><td>${escapeHtml(formatLkr(r.revenue))}</td></tr>`).join('') || '<tr><td colspan="3">No data</td></tr>'}
      </tbody></table>
      <h2>Payment method breakdown</h2>
      <table><thead><tr><th>Method</th><th>Payments</th><th>Amount</th><th>Share</th></tr></thead><tbody>
        ${d.methodRows.map((m) => `<tr><td>${escapeHtml(m.method)}</td><td>${m.count}</td><td>${escapeHtml(formatLkr(m.amount))}</td><td>${m.pct}%</td></tr>`).join('') || '<tr><td colspan="4">No data</td></tr>'}
      </tbody></table>
    `;
    printHtml('Ransilu Express Report', body);
  };

  if (loading) {
    return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}</div>;
  }

  const d = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Reports & Analytics</h2>
          <p className="text-xs text-slate-500">Revenue, tickets, occupancy and route performance with CSV and PDF export.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${selectCls} h-9 w-40 text-xs`} value={range} onChange={(e) => setRange(e.target.value as RangeId)}>
            {(Object.keys(RANGE_LABELS) as RangeId[]).map((k) => <option key={k} value={k}>{RANGE_LABELS[k]}</option>)}
          </select>
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          <button type="button" onClick={exportCsv} className={btnSecondary}><Download className="h-3.5 w-3.5" /> Export CSV</button>
          <button type="button" onClick={exportPdf} className={btnSecondary}><Printer className="h-3.5 w-3.5" /> Export PDF</button>
        </div>
      </div>

      <ErrorBanner message={error} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Revenue · ${RANGE_LABELS[range]}`} value={formatLkr(d.rangeRevenue)} sub={`${d.refundedCount} refund(s) · ${formatLkr(d.refundedAmount)}`} icon={<TrendingUp className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Tickets sold" value={d.ticketsSold} sub={`${d.rangeBookings.length} bookings created`} icon={<Ticket className="h-4 w-4" />} tone="blue" />
        <StatCard label="Seat occupancy" value={`${d.occupancyPct}%`} sub={`${d.occupied} of ${d.capacity} seats on trips in range`} icon={<Percent className="h-4 w-4" />} tone="purple" />
        <StatCard label="Cancelled bookings" value={d.cancelledBookings.length} sub={`Value ${formatLkr(d.cancelledValue)}`} icon={<XCircle className="h-4 w-4" />} tone="red" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Daily revenue" subtitle="Verified payments · last 14 days" padding="p-4">
          <BarChart data={d.dailyChart} color="#059669" height={160} formatValue={(v) => `LKR ${shortLkr(v)}`} />
        </Card>
        <Card title="Monthly revenue" subtitle="Verified payments · last 6 months" padding="p-4">
          <BarChart data={d.monthlyChart} color="#0B1F3A" height={160} formatValue={(v) => `LKR ${shortLkr(v)}`} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Revenue per trip" subtitle={`Top trips · ${RANGE_LABELS[range]}`} padding="p-0">
          {d.tripRows.length === 0 ? (
            <div className="p-5"><EmptyState icon={<BarChart3 className="h-7 w-7" />} title="No trip activity in this range" /></div>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-2.5 font-semibold">Trip</th>
                    <th className="px-3 py-2.5 font-semibold">Tickets</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {d.tripRows.map((t) => (
                    <tr key={t.tripId} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-2.5">
                        <p className="font-bold text-slate-800">{t.label}</p>
                        <p className="text-[10px] text-slate-400">{t.sub}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{t.tickets}</td>
                      <td className="px-5 py-2.5 text-right font-bold text-slate-800">{formatLkr(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Most popular routes" subtitle={`Confirmed tickets · ${RANGE_LABELS[range]}`} padding="p-0">
          {d.routeRows.length === 0 ? (
            <div className="p-5"><EmptyState icon={<RouteIcon className="h-7 w-7" />} title="No route activity in this range" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-2.5 font-semibold">#</th>
                    <th className="px-3 py-2.5 font-semibold">Route</th>
                    <th className="px-3 py-2.5 font-semibold">Tickets</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Booking value</th>
                  </tr>
                </thead>
                <tbody>
                  {d.routeRows.map((r, i) => (
                    <tr key={r.label} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-2.5 font-bold text-slate-400">{i + 1}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-800">{r.label}</td>
                      <td className="px-3 py-2.5 text-slate-600">{r.tickets}</td>
                      <td className="px-5 py-2.5 text-right font-semibold text-slate-800">{formatLkr(r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Payment method breakdown" subtitle={`Verified payments · ${RANGE_LABELS[range]}`} padding="p-4">
          {d.methodRows.length === 0 ? (
            <EmptyState title="No verified payments in this range" />
          ) : (
            <div className="space-y-3">
              {d.methodRows.map((m) => (
                <div key={m.method}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{m.method} <span className="font-normal text-slate-400">({m.count})</span></span>
                    <span className="font-bold text-slate-800">{formatLkr(m.amount)} · {m.pct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#0B1F3A]" style={{ width: `${Math.min(100, m.pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Cancelled bookings" subtitle={`${RANGE_LABELS[range]} · ${d.cancelledBookings.length} cancelled`} padding="p-0">
          {d.cancelledBookings.length === 0 ? (
            <div className="p-5"><EmptyState title="No cancellations in this range" /></div>
          ) : (
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-2.5 font-semibold">Booking</th>
                    <th className="px-3 py-2.5 font-semibold">Cancelled at</th>
                    <th className="px-3 py-2.5 font-semibold">Value</th>
                    <th className="px-5 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {d.cancelledBookings.slice(0, 30).map((b) => (
                    <tr key={b.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-2.5 font-bold text-slate-800">{b.booking_ref}</td>
                      <td className="px-3 py-2.5 text-slate-500">{formatDateTime(b.cancelled_at)}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">{formatLkr(b.total_amount_lkr)}</td>
                      <td className="px-5 py-2.5"><Pill label="Cancelled" cls="border-red-200 bg-red-50 text-red-700" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {payments.length === 0 && (
        <Card padding="p-4">
          <p className="text-[11px] text-slate-500">
            Tip: revenue figures only include verified payments (status <code className="font-mono">{paymentStatusMeta('verified').label}</code>). Record cash or bank receipts from the Payments page to see them here.
          </p>
        </Card>
      )}
    </div>
  );
}
