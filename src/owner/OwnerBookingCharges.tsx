import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, RefreshCw, Ticket, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import { MBadge, MEmpty, MError, MSkeleton, mCard } from './OwnerUi';

const BOOKING_CHARGE_LKR = 50;

type Scope = 'today' | 'week' | 'month' | 'all';

interface ChargeBookingRow {
  id: string;
  booking_ref: string;
  customer_name: string | null;
  customer_phone: string | null;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trips: {
    departure_time: string;
    routes: { origin: string; destination: string } | null;
    buses: { name: string; registration_number: string } | null;
  } | null;
  seat_reservations: Array<{ seat_number: string; status: string }> | null;
}

function colomboYmd(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function OwnerBookingCharges({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<ChargeBookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('today');
  const [dateFilter, setDateFilter] = useState('');

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('bookings')
      .select(
        'id, booking_ref, customer_name, customer_phone, status, total_amount_lkr, created_at, trips!bookings_trip_id_fkey(departure_time, routes(origin, destination), buses(name, registration_number)), seat_reservations(seat_number, status)'
      )
      .eq('status', 'confirmed')
      .order('created_at', { ascending: false })
      .limit(500);
    if (err) setError(err.message);
    else setRows((data || []) as unknown as ChargeBookingRow[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const todayYmd = useMemo(() => colomboYmd(new Date()), []);
  const monthPrefix = todayYmd.slice(0, 7);
  const weekStartYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return colomboYmd(d);
  }, []);

  const summary = useMemo(() => {
    let today = 0;
    let week = 0;
    let month = 0;
    for (const r of rows) {
      const ymd = colomboYmd(r.created_at);
      if (ymd === todayYmd) today++;
      if (ymd >= weekStartYmd) week++;
      if (ymd.startsWith(monthPrefix)) month++;
    }
    return {
      today,
      week,
      month,
      all: rows.length,
    };
  }, [rows, todayYmd, weekStartYmd, monthPrefix]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const ymd = colomboYmd(r.created_at);
      if (dateFilter) return ymd === dateFilter;
      if (scope === 'today') return ymd === todayYmd;
      if (scope === 'week') return ymd >= weekStartYmd;
      if (scope === 'month') return ymd.startsWith(monthPrefix);
      return true;
    });
  }, [rows, scope, dateFilter, todayYmd, weekStartYmd, monthPrefix]);

  const filteredTotal = filtered.length * BOOKING_CHARGE_LKR;

  return (
    <div className="space-y-4">
      {/* Header row with Back */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBF7] bg-white px-3.5 py-2 text-xs font-bold text-[#022B3A] shadow-2xs transition hover:bg-[#E1E5F2]/60 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </button>

        <button
          type="button"
          onClick={() => load(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBF7] bg-white px-3.5 py-2 text-xs font-bold text-[#022B3A] hover:bg-[#E1E5F2]/60 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Hero Summary Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#022B3A] via-[#0E4A5C] to-[#1F7A8C] p-5 text-white shadow-[0_12px_28px_rgba(2,43,58,0.22)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#BFDBF7]">
              Booking Charge Breakdown
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight">{formatLkr(filteredTotal)}</p>
            <p className="mt-1 text-xs font-medium text-[#E1E5F2]/90">
              {filtered.length} confirmed {filtered.length === 1 ? 'booking' : 'bookings'} ×{' '}
              {formatLkr(BOOKING_CHARGE_LKR)} per booking
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm">
            <Wallet className="h-5 w-5 text-[#BFDBF7]" />
          </span>
        </div>

        {/* Mini period pills */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ['today', 'Today', summary.today],
              ['week', 'Last 7 days', summary.week],
              ['month', 'This month', summary.month],
              ['all', 'All time', summary.all],
            ] as const
          ).map(([id, label, count]) => {
            const active = !dateFilter && scope === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setDateFilter('');
                  setScope(id);
                }}
                className={`rounded-2xl px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? 'bg-white text-[#022B3A] shadow-sm'
                    : 'bg-white/12 text-white hover:bg-white/20'
                }`}
              >
                <p className={`text-[10px] font-bold uppercase tracking-wide ${active ? 'text-[#1F7A8C]' : 'text-[#BFDBF7]'}`}>
                  {label}
                </p>
                <p className="mt-0.5 text-base font-extrabold">{formatLkr(count * BOOKING_CHARGE_LKR)}</p>
                <p className={`text-[10px] font-semibold ${active ? 'text-[#022B3A]/65' : 'text-white/75'}`}>
                  {count} bk
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {error && <MError message={error} />}

      {/* Search by Date */}
      <div className={`${mCard} flex flex-wrap items-center justify-between gap-2.5`}>
        <label className="flex items-center gap-2 text-xs font-bold text-[#022B3A]">
          <CalendarDays className="h-4 w-4 text-[#1F7A8C]" />
          <span>Search by date</span>
        </label>
        <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter booking charges by date"
            className="h-9 min-w-0 flex-1 rounded-xl border border-[#BFDBF7] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#022B3A] focus:border-[#1F7A8C] focus:outline-none sm:w-44 sm:flex-initial"
          />
          {dateFilter ? (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="rounded-xl border border-[#BFDBF7] bg-white px-3 py-2 text-[11px] font-bold text-[#1F7A8C] hover:bg-[#E1E5F2]/60"
            >
              Clear
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDateFilter(todayYmd)}
              className="rounded-xl border border-[#BFDBF7] bg-[#E1E5F2]/60 px-3 py-2 text-[11px] font-bold text-[#022B3A] hover:bg-[#BFDBF7]/60"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Booking Charge Entries */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#022B3A]">
            {dateFilter
              ? `Bookings on ${dateFilter} (${filtered.length})`
              : `Confirmed Bookings (${filtered.length})`}
          </h2>
          <span className="text-[11px] font-semibold text-[#1F7A8C]">Rs. 50 / booking</span>
        </div>

        {loading ? (
          <MSkeleton />
        ) : filtered.length === 0 ? (
          <MEmpty
            icon={<Ticket className="h-6 w-6" />}
            title="No confirmed bookings in this period"
            text="Try switching to Last 7 days, This month, or All time."
          />
        ) : (
          filtered.map((r) => {
            const seats = (r.seat_reservations || [])
              .filter((s) => s.status === 'confirmed')
              .map((s) => s.seat_number);
            return (
              <div key={r.id} className={`${mCard} flex items-center justify-between gap-3`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-extrabold text-[#022B3A]">
                      {r.booking_ref}
                    </span>
                    <MBadge tone="blue">
                      {seats.length > 0 ? `Seat ${seats.join(', ')}` : 'Confirmed'}
                    </MBadge>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-[#022B3A]">
                    {r.customer_name || 'Passenger'}
                    {r.customer_phone ? (
                      <span className="ml-1.5 text-xs font-medium text-[#1F7A8C]">
                        · {r.customer_phone}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500">
                    <span>
                      {r.trips?.routes?.origin || '—'} → {r.trips?.routes?.destination || '—'}
                    </span>
                    {r.trips?.buses?.registration_number && (
                      <span>· {r.trips.buses.registration_number}</span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" />
                      {formatColomboDate(r.created_at)} · {formatColomboTime(r.created_at)}
                    </span>
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="rounded-xl bg-[#E1E5F2] px-2.5 py-1 text-sm font-extrabold text-[#022B3A]">
                    + {formatLkr(BOOKING_CHARGE_LKR)}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-slate-400">
                    Ticket {formatLkr(r.total_amount_lkr)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
