import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  CalendarDays,
  CalendarClock,
  Armchair,
  Users,
  XCircle,
  Wallet,
  Clock,
  RefreshCw,
  AlertTriangle,
  Bell,
  TrendingUp,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatColomboTime, formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import {
  bookingStatusMeta,
  formatDateTime,
  tripStatusMeta,
  type DashboardData,
} from '../adminUtils';
import { BarChart, Card, EmptyState, ErrorBanner, Pill, StatCard, btnSecondary } from '../adminUi';

function shortLkr(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function AdminDashboard({ profile }: { profile: UserProfile }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (soft = false) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const { data: res, error: err } = await supabase.rpc('admin_get_dashboard');
    if (err) setError(err.message);
    else setData(res as DashboardData);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ))}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-3">
        <ErrorBanner message={error} />
        <button type="button" onClick={() => load()} className={btnSecondary}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const d = data;
  const chartData = d.chart || [];
  const alerts: Array<{ id: string; tone: 'red' | 'amber' | 'blue'; icon: React.ReactNode; title: string; text: string }> = [];
  if (d.pending_payments_count > 0) {
    alerts.push({
      id: 'pending-pay',
      tone: 'amber',
      icon: <Clock className="h-4 w-4" />,
      title: `${d.pending_payments_count} booking${d.pending_payments_count === 1 ? '' : 's'} with pending payment`,
      text: `Outstanding amount: ${formatLkr(d.pending_payments_amount_lkr)}. Record payments from the Payments page.`,
    });
  }
  if (d.failed_payments > 0) {
    alerts.push({
      id: 'failed-pay',
      tone: 'red',
      icon: <AlertTriangle className="h-4 w-4" />,
      title: `${d.failed_payments} failed payment${d.failed_payments === 1 ? '' : 's'}`,
      text: 'Review failed transactions on the Payments page.',
    });
  }
  for (const n of d.notifications || []) {
    alerts.push({
      id: `n-${n.id}`,
      tone: n.type === 'payment' || n.type === 'cancellation' ? 'red' : 'blue',
      icon: <Bell className="h-4 w-4" />,
      title: n.subject,
      text: `${n.body} · ${formatDateTime(n.created_at)}`,
    });
  }

  const toneClasses: Record<string, string> = {
    red: 'bg-red-50 text-red-600 border-red-100',
    amber: 'bg-amber-50 text-amber-600 border-amber-100',
    blue: 'bg-blue-50 text-blue-600 border-blue-100',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Welcome back, {profile.full_name || 'Admin'}</h2>
          <p className="text-xs text-slate-500">Live overview of bookings, departures, revenue and fleet activity.</p>
        </div>
        <button type="button" onClick={() => load(true)} className={btnSecondary} disabled={refreshing}>
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total bookings" value={d.total_bookings} sub={`Today: ${d.todays_bookings}`} icon={<Ticket className="h-4 w-4" />} tone="slate" />
        <StatCard label="Today's bookings" value={d.todays_bookings} sub="Confirmed since midnight (Colombo)" icon={<CalendarDays className="h-4 w-4" />} tone="blue" />
        <StatCard label="Upcoming journeys" value={d.upcoming_journeys} sub="Scheduled & boarding trips" icon={<CalendarClock className="h-4 w-4" />} tone="blue" />
        <StatCard label="Available seats" value={d.available_seats.toLocaleString()} sub="Across upcoming trips" icon={<Armchair className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Occupied seats" value={d.occupied_seats.toLocaleString()} sub={`${d.held_seats} temporarily reserved`} icon={<Users className="h-4 w-4" />} tone="purple" />
        <StatCard label="Cancelled bookings" value={d.cancelled_bookings} sub="All time" icon={<XCircle className="h-4 w-4" />} tone="red" />
        <StatCard label="Total revenue" value={formatLkr(d.total_revenue_lkr)} sub="Verified payments" icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <StatCard
          label="Pending payments"
          value={d.pending_payments_count}
          sub={`${formatLkr(d.pending_payments_amount_lkr)} outstanding`}
          icon={<Clock className="h-4 w-4" />}
          tone="amber"
        />
      </div>

      {/* Alerts + charts */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Important notifications" subtitle="Alerts requiring attention" className="xl:col-span-1" padding="p-4">
          {alerts.length === 0 ? (
            <EmptyState icon={<Bell className="h-6 w-6" />} title="All clear" text="No pending payments or alerts right now." />
          ) : (
            <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
              {alerts.slice(0, 10).map((a) => (
                <div key={a.id} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 ${toneClasses[a.tone]}`}>
                  <span className="mt-0.5 shrink-0">{a.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-snug">{a.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] opacity-80">{a.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Booking trend" subtitle="Daily bookings · last 14 days" padding="p-4">
          <BarChart
            data={chartData.map((c) => ({ label: c.date.slice(8), value: c.bookings }))}
            color="#0B1F3A"
            height={170}
          />
          <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
            Total in period: {chartData.reduce((s, c) => s + c.bookings, 0)} bookings
          </p>
        </Card>

        <Card title="Revenue trend" subtitle="Verified payments · last 14 days" padding="p-4">
          <BarChart
            data={chartData.map((c) => ({ label: c.date.slice(8), value: c.revenue }))}
            color="#059669"
            height={170}
            formatValue={(v) => `LKR ${shortLkr(v)}`}
          />
          <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
            Total in period: {formatLkr(chartData.reduce((s, c) => s + c.revenue, 0))}
          </p>
        </Card>
      </div>

      {/* Tables row */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card
          title="Recent bookings"
          subtitle="Latest reservations across all channels"
          className="xl:col-span-2"
          padding="p-0"
          actions={
            <Link to="/admin/bookings" className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0B1F3A] hover:underline">
              View all <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {d.recent_bookings.length === 0 ? (
            <div className="p-5"><EmptyState title="No bookings yet" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-2.5 font-semibold">Booking</th>
                    <th className="px-3 py-2.5 font-semibold">Customer</th>
                    <th className="px-3 py-2.5 font-semibold">Journey</th>
                    <th className="px-3 py-2.5 font-semibold">Seats</th>
                    <th className="px-3 py-2.5 font-semibold">Amount</th>
                    <th className="px-3 py-2.5 font-semibold">Payment</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recent_bookings.map((b) => {
                    const sm = bookingStatusMeta(b.status);
                    return (
                      <tr key={b.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                        <td className="px-5 py-2.5 font-bold text-slate-800">{b.booking_ref}</td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-700">{b.customer_name || '—'}</p>
                          <p className="text-[10px] text-slate-400">{b.customer_phone || '—'}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-slate-700">{b.origin} → {b.destination}</p>
                          <p className="text-[10px] text-slate-400">{formatDateTime(b.departure_time)}</p>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{b.seats.length ? b.seats.join(', ') : '—'}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">{formatLkr(b.total_amount_lkr)}</td>
                        <td className="px-3 py-2.5">
                          <Pill
                            label={b.paid ? 'Paid' : 'Unpaid'}
                            cls={b.paid ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}
                          />
                        </td>
                        <td className="px-3 py-2.5"><Pill label={sm.label} cls={sm.cls} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Upcoming departures"
          subtitle="Next scheduled trips"
          padding="p-4"
          actions={
            <Link to="/admin/trips" className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0B1F3A] hover:underline">
              Trips <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {d.upcoming_departures.length === 0 ? (
            <EmptyState title="No upcoming departures" />
          ) : (
            <div className="space-y-2.5">
              {d.upcoming_departures.map((t) => {
                const sm = tripStatusMeta(t.status);
                const fill = t.total_seats > 0 ? Math.round(((t.total_seats - t.available_seats) / t.total_seats) * 100) : 0;
                return (
                  <div key={t.id} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">{t.origin} → {t.destination}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{t.bus_name} · {t.registration_number}</p>
                      </div>
                      <Pill label={sm.label} cls={sm.cls} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{formatDateTime(t.departure_time)}</span>
                      <span className="font-semibold text-slate-700">{t.available_seats}/{t.total_seats} free</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-[#0B1F3A]" style={{ width: `${fill}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Card title="Recent cancellations" subtitle="Last cancelled bookings" padding="p-0">
        {d.recent_cancellations.length === 0 ? (
          <div className="p-5"><EmptyState title="No cancellations" text="Great — no bookings have been cancelled recently." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">Booking</th>
                  <th className="px-3 py-2.5 font-semibold">Customer</th>
                  <th className="px-3 py-2.5 font-semibold">Journey</th>
                  <th className="px-3 py-2.5 font-semibold">Amount</th>
                  <th className="px-3 py-2.5 font-semibold">Cancelled</th>
                  <th className="px-3 py-2.5 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody>
                {d.recent_cancellations.map((c) => (
                  <tr key={c.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-2.5 font-bold text-slate-800">{c.booking_ref}</td>
                    <td className="px-3 py-2.5 text-slate-700">{c.customer_name || '—'}<span className="block text-[10px] text-slate-400">{c.customer_phone}</span></td>
                    <td className="px-3 py-2.5 text-slate-600">{c.origin} → {c.destination}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-700">{formatLkr(c.total_amount_lkr)}</td>
                    <td className="px-3 py-2.5 text-slate-500">{c.cancelled_at ? `${formatDateTime(c.cancelled_at)} · ${formatColomboTime(c.cancelled_at)}` : '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500">{c.cancellation_reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
