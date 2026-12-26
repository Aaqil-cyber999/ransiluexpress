import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, ClipboardList, MapPin, Search, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLkr } from '../lib/format';
import type { BusLayoutConfig } from '../types/booking';
import {
  formatDateTime,
  tripStatusMeta,
  type AdminTrip,
} from '../admin/adminUtils';
import { AdminSeatMap, type AdminSeatInfo } from '../admin/AdminSeatMap';
import {
  MBadge,
  MChip,
  MEmpty,
  MError,
  MNotice,
  MRefresh,
  MSkeleton,
  Sheet,
  mBtn,
  mBtnGhost,
  mCard,
  mInput,
  mSelect,
} from './OwnerUi';
import { RouteSwitcher, corridorForRoute, corridorTitle, type CorridorId } from './OwnerRoute';
import { normalizeDays, type DayKey } from '../lib/operatingDays';

type TripWithBus = AdminTrip & {
  buses?: {
    name: string;
    registration_number: string;
    total_seats: number;
    bus_type?: string;
    operating_days?: string[] | null;
    layout_config?: BusLayoutConfig | null;
  } | null;
};

interface ManifestRow {
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  booking_ref: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  booking_status: string | null;
}

interface SeatResRow {
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  expires_at: string | null;
  bookings: {
    booking_ref: string;
    customer_name: string;
    customer_phone: string;
    status: string;
  } | null;
}

type TripFilter = 'today' | 'tomorrow' | 'week' | 'all30';
type SheetMode = 'detail' | 'manifest' | 'seats';

function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

const TRIP_STATUSES = ['scheduled', 'boarding', 'departed', 'completed', 'cancelled'];

function colomboDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function isBusRunningOnTripDay(trip: TripWithBus): boolean {
  const days = normalizeDays(trip.buses?.operating_days);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo',
    weekday: 'short',
  })
    .format(new Date(trip.departure_time))
    .toLowerCase()
    .slice(0, 3) as DayKey;
  return days.includes(weekday);
}

export function OwnerTrips({ profile }: { profile: { role?: string } }) {
  void profile;
  const [trips, setTrips] = useState<TripWithBus[]>([]);
  const [seatCounts, setSeatCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<TripFilter>('today');
  const [search, setSearch] = useState('');
  const [corridor, setCorridor] = useState<CorridorId | null>(null);

  const [sheetTripId, setSheetTripId] = useState<string | null>(null);
  const [mode, setMode] = useState<SheetMode>('detail');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [statusValue, setStatusValue] = useState('scheduled');
  const [manifest, setManifest] = useState<ManifestRow[] | null>(null);
  const [seatInfo, setSeatInfo] = useState<Record<string, AdminSeatInfo>>({});
  const [seatRes, setSeatRes] = useState<SeatResRow[]>([]);
  const [tappedSeat, setTappedSeat] = useState<string | null>(null);
  const [confirmSeat, setConfirmSeat] = useState<{ number: string; action: 'block' | 'unblock' } | null>(null);
  const [seatsLoading, setSeatsLoading] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    const { data, error: dbError } = await supabase
      .from('trips')
      .select(
        'id, route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, bus_type, operating_days, layout_config)'
      )
      .order('departure_time', { ascending: true })
      .limit(80);
    if (dbError) setError(dbError.message);
    else {
      const rows = (data || []) as unknown as TripWithBus[];
      setTrips(rows);
      const ids = rows.map((r) => r.id);
      if (ids.length > 0) {
        const { data: seatData } = await supabase
          .from('seat_reservations')
          .select('trip_id, status, expires_at')
          .in('trip_id', ids)
          .in('status', ['confirmed', 'held'])
          .limit(1200);
        const now = Date.now();
        const counts: Record<string, number> = {};
        for (const s of (seatData || []) as unknown as Array<{ trip_id: string; status: string; expires_at: string | null }>) {
          if (s.status === 'confirmed' || !s.expires_at || new Date(s.expires_at).getTime() > now) {
            counts[s.trip_id] = (counts[s.trip_id] || 0) + 1;
          }
        }
        setSeatCounts(counts);
      } else {
        setSeatCounts({});
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('owner-trips')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'seat_reservations' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const corridorTrips = useMemo(() => {
    const activeDayTrips = trips.filter(isBusRunningOnTripDay);
    return corridor
      ? activeDayTrips.filter((t) => corridorForRoute(t.routes?.origin, t.routes?.destination) === corridor)
      : activeDayTrips;
  }, [trips, corridor]);

  const counts = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const tomorrow = addDaysYmd(today, 1);
    const weekEnd = addDaysYmd(today, 6);
    const monthEnd = addDaysYmd(today, 29);
    let todayCount = 0;
    let tomorrowCount = 0;
    let weekCount = 0;
    let all30Count = 0;
    for (const t of corridorTrips) {
      const day = colomboDay(t.departure_time);
      if (day === today) todayCount += 1;
      if (day === tomorrow) tomorrowCount += 1;
      if (day >= today && day <= weekEnd) weekCount += 1;
      if (day >= today && day <= monthEnd) all30Count += 1;
    }
    return { today: todayCount, tomorrow: tomorrowCount, week: weekCount, all30: all30Count };
  }, [corridorTrips]);

  const filtered = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const tomorrow = addDaysYmd(today, 1);
    const weekEnd = addDaysYmd(today, 6);
    const monthEnd = addDaysYmd(today, 29);
    const q = search.trim().toLowerCase();
    return corridorTrips
      .filter((t) => {
        const day = colomboDay(t.departure_time);
        if (filter === 'today') return day === today;
        if (filter === 'tomorrow') return day === tomorrow;
        if (filter === 'week') return day >= today && day <= weekEnd;
        return day >= today && day <= monthEnd;
      })
      .filter((t) => {
        if (!q) return true;
        const label = `${t.routes?.origin} ${t.routes?.destination} ${t.buses?.registration_number} ${t.buses?.name}`.toLowerCase();
        return label.includes(q);
      })
      .sort((a, b) => new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime())
      .slice(0, 120);
  }, [corridorTrips, filter, search]);

  const remainingFor = (t: TripWithBus) => {
    const total = t.buses?.total_seats || 0;
    const blocked = (t.blocked_seats || []).length;
    const booked = seatCounts[t.id] || 0;
    return Math.max(0, total - blocked - booked);
  };

  const remainingTone = (rem: number): 'green' | 'amber' | 'red' => (rem <= 0 ? 'red' : rem <= 5 ? 'amber' : 'green');

  const selected = useMemo(() => corridorTrips.find((t) => t.id === sheetTripId) || null, [corridorTrips, sheetTripId]);

  const openTrip = (t: TripWithBus) => {
    setSheetTripId(t.id);
    setMode('detail');
    setActionError(null);
    setNotice(null);
    setStatusValue(t.status);
    setManifest(null);
    setSeatInfo({});
    setSeatRes([]);
    setTappedSeat(null);
  };

  const closeSheet = () => {
    setSheetTripId(null);
    setMode('detail');
    setActionError(null);
  };

  const saveStatus = async (trip: TripWithBus) => {
    setBusy(true);
    setActionError(null);
    const { error: dbError } = await supabase.from('trips').update({ status: statusValue }).eq('id', trip.id);
    setBusy(false);
    if (dbError) {
      setActionError(dbError.message);
      return;
    }
    setNotice(`${trip.routes ? `${trip.routes.origin} → ${trip.routes.destination}` : 'Trip'} marked as ${statusValue}.`);
    await load(true);
  };

  const openManifest = async (trip: TripWithBus) => {
    setMode('manifest');
    setActionError(null);
    setManifest(null);
    const { data, error: rpcError } = await supabase.rpc('admin_get_trip_manifest', { p_trip_id: trip.id });
    if (rpcError) {
      setActionError(rpcError.message);
      return;
    }
    setManifest((data || []) as ManifestRow[]);
  };

  const openSeats = async (trip: TripWithBus) => {
    setMode('seats');
    setActionError(null);
    setTappedSeat(null);
    setSeatsLoading(true);
    const { data, error: dbError } = await supabase
      .from('seat_reservations')
      .select('seat_number, status, passenger_name, passenger_gender, expires_at, bookings(booking_ref, customer_name, customer_phone, status)')
      .eq('trip_id', trip.id)
      .in('status', ['held', 'confirmed']);
    setSeatsLoading(false);
    if (dbError) {
      setActionError(dbError.message);
      return;
    }
    const rows = (data || []) as unknown as SeatResRow[];
    setSeatRes(rows);
    const map: Record<string, AdminSeatInfo> = {};
    for (const s of trip.blocked_seats || []) map[s] = { status: 'blocked' };
    const now = Date.now();
    for (const r of rows) {
      if (r.status === 'confirmed') {
        map[r.seat_number] = {
          status: 'confirmed',
          passenger_name: r.passenger_name,
          passenger_gender: r.passenger_gender,
          booking_ref: r.bookings?.booking_ref,
          customer_name: r.bookings?.customer_name,
          customer_phone: r.bookings?.customer_phone,
          booking_status: r.bookings?.status,
        };
      } else if (r.status === 'held' && (!r.expires_at || new Date(r.expires_at).getTime() > now)) {
        map[r.seat_number] = {
          status: 'held',
          passenger_name: r.passenger_name,
          passenger_gender: r.passenger_gender,
          booking_ref: r.bookings?.booking_ref,
          customer_name: r.bookings?.customer_name,
          customer_phone: r.bookings?.customer_phone,
          expires_at: r.expires_at,
        };
      }
    }
    setSeatInfo(map);
  };

  const toggleBlockSeat = (_trip: TripWithBus, seatNumber: string) => {
    const current = seatInfo[seatNumber]?.status || 'available';
    if (current === 'confirmed') {
      setTappedSeat(seatNumber);
      return;
    }
    if (current === 'held') {
      setActionError(`Seat ${seatNumber} is temporarily held by a passenger and cannot be blocked.`);
      return;
    }
    setActionError(null);
    setConfirmSeat({ number: seatNumber, action: current === 'blocked' ? 'unblock' : 'block' });
  };

  const executeSeatAction = async (trip: TripWithBus, seatNumber: string, action: 'block' | 'unblock') => {
    setActionError(null);
    setBusy(true);
    const blocked = trip.blocked_seats || [];
    const next = action === 'unblock' ? blocked.filter((s) => s !== seatNumber) : Array.from(new Set([...blocked, seatNumber]));
    const { error: dbError } = await supabase.from('trips').update({ blocked_seats: next }).eq('id', trip.id);
    setBusy(false);
    setConfirmSeat(null);
    if (dbError) {
      setActionError(dbError.message);
      return;
    }
    setSeatInfo((prev) => {
      const copy = { ...prev };
      if (action === 'unblock') delete copy[seatNumber];
      else copy[seatNumber] = { status: 'blocked' };
      return copy;
    });
    setNotice(action === 'unblock' ? `Seat ${seatNumber} unblocked.` : `Seat ${seatNumber} blocked.`);
    await load(true);
  };

  const layout = selected?.buses?.layout_config || null;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <MChip active={corridor === null} onClick={() => setCorridor(null)}>
            All Routes ({trips.length})
          </MChip>
          <MChip active={corridor === 'gampola'} onClick={() => setCorridor('gampola')}>
            Gampola ↔ Colombo
          </MChip>
          <MChip active={corridor === 'kandy'} onClick={() => setCorridor('kandy')}>
            Kandy ↔ Colombo
          </MChip>
        </div>
        {corridor && (
          <RouteSwitcher
            value={corridor}
            onChange={(id) => {
              setCorridor(id);
              setSearch('');
              closeSheet();
            }}
          />
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilter('today')}
          className={`${mCard} text-left transition active:scale-[0.98] ${filter === 'today' ? 'ring-2 ring-[#1F7A8C]' : ''}`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">Today</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{counts.today}</p>
          <p className="text-[10px] text-[#022B3A]/60">departures</p>
        </button>
        <button
          type="button"
          onClick={() => setFilter('tomorrow')}
          className={`${mCard} text-left transition active:scale-[0.98] ${filter === 'tomorrow' ? 'ring-2 ring-[#1F7A8C]' : ''}`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">Tomorrow</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{counts.tomorrow}</p>
          <p className="text-[10px] text-[#022B3A]/60">departures</p>
        </button>
        <button
          type="button"
          onClick={() => setFilter('week')}
          className={`${mCard} text-left transition active:scale-[0.98] ${filter === 'week' ? 'ring-2 ring-[#1F7A8C]' : ''}`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">This Week</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{counts.week}</p>
          <p className="text-[10px] text-[#022B3A]/60">next 7 days</p>
        </button>
        <button
          type="button"
          onClick={() => setFilter('all30')}
          className={`${mCard} text-left transition active:scale-[0.98] ${filter === 'all30' ? 'ring-2 ring-[#1F7A8C]' : ''}`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">All (30 Days)</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{counts.all30}</p>
          <p className="text-[10px] text-[#022B3A]/60">next 30 days</p>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1F7A8C]" />
          <input
            className={`${mInput} pl-10`}
            placeholder="Search route or bus number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {(
          [
            ['today', `Today (${counts.today})`],
            ['tomorrow', `Tomorrow (${counts.tomorrow})`],
            ['week', `This Week (${counts.week})`],
            ['all30', `All · 30 Days (${counts.all30})`],
          ] as Array<[TripFilter, string]>
        ).map(([id, label]) => (
          <MChip key={id} active={filter === id} onClick={() => setFilter(id)}>
            {label}
          </MChip>
        ))}
      </div>

      <MError message={error} />
      <MNotice message={notice} />

      {loading ? (
        <MSkeleton />
      ) : filtered.length === 0 ? (
        <MEmpty
          icon={<CalendarClock className="h-8 w-8" />}
          title="No trips in this view"
          text={`No ${corridorTitle(corridor)} trips match this filter or search.`}
        />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((t) => {
            const st = tripStatusMeta(t.status);
            const total = Math.max(0, (t.buses?.total_seats || 0) - (t.blocked_seats || []).length);
            const rem = remainingFor(t);
            const booked = Math.max(0, total - rem);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => openTrip(t)}
                className={`${mCard} block w-full text-left transition active:scale-[0.99]`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-slate-900">
                      {t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip'}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-600">{formatDateTime(t.departure_time)}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t.buses?.name || 'Bus'} · {t.buses?.registration_number || '—'} · {t.buses?.total_seats || '—'} seats
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                    <span className="text-sm font-extrabold text-slate-900">{formatLkr(t.price_lkr)}</span>
                  </div>
                </div>
                <div className="mt-2.5 border-t border-[#E1E5F2] pt-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#022B3A]">{booked} of {total} seats booked</span>
                    <MBadge tone={remainingTone(rem)}>{rem <= 0 ? 'Full' : `${rem} left`}</MBadge>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E1E5F2]">
                    <div
                      className={`h-full rounded-full ${rem <= 0 ? 'bg-red-500' : rem <= 5 ? 'bg-amber-400' : 'bg-[#1F7A8C]'}`}
                      style={{ width: `${total > 0 ? Math.min(100, Math.round((booked / total) * 100)) : 0}%` }}
                    />
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        openTrip(t);
                        void openSeats(t);
                      }}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] text-[11px] font-bold text-white"
                    >
                      <Users className="h-3.5 w-3.5 text-[#BFDBF7]" /> Seat Map
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        openTrip(t);
                        void openManifest(t);
                      }}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[#BFDBF7] bg-[#E1E5F2]/60 text-[11px] font-bold text-[#022B3A]"
                    >
                      <ClipboardList className="h-3.5 w-3.5 text-[#1F7A8C]" /> Manifest
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Sheet
        open={Boolean(selected)}
        onClose={closeSheet}
        title={selected?.routes ? `${selected.routes.origin} → ${selected.routes.destination}` : 'Trip'}
        subtitle={selected ? formatDateTime(selected.departure_time) : undefined}
      >
        {selected && (
          <div className="space-y-4">
            <MError message={actionError} />
            <MNotice message={notice} />

            {mode === 'detail' && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tripStatusMeta(selected.status).cls}`}>
                    {tripStatusMeta(selected.status).label}
                  </span>
                  <MBadge tone="slate">{selected.buses?.bus_type || 'Bus'}</MBadge>
                  <MBadge tone="blue">{selected.buses?.total_seats || '—'} seats</MBadge>
                  {(() => {
                    const rem = remainingFor(selected);
                    return <MBadge tone={remainingTone(rem)}>{rem <= 0 ? 'Full' : `${rem} seats left`}</MBadge>;
                  })()}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Departure</p>
                      <p className="mt-0.5 font-bold text-slate-800">{formatDateTime(selected.departure_time)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Fare</p>
                      <p className="mt-0.5 font-extrabold text-slate-900">{formatLkr(selected.price_lkr)}</p>
                    </div>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 border-t border-slate-200 pt-2 text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {selected.buses?.name} · {selected.buses?.registration_number} · {selected.buses?.bus_type || '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Boarding {(selected.blocked_seats || []).length > 0 ? `${(selected.blocked_seats || []).length} seat(s) blocked` : 'no blocked seats'}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Trip status</label>
                  <div className="flex gap-2">
                    <select className={mSelect} value={statusValue} onChange={(e) => setStatusValue(e.target.value)}>
                      {TRIP_STATUSES.map((s) => (
                        <option key={s} value={s}>{tripStatusMeta(s).label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => saveStatus(selected)}
                      disabled={busy || statusValue === selected.status}
                      className="inline-flex h-11 shrink-0 items-center rounded-xl bg-[#0B1F3A] px-4 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-40"
                    >
                      {busy ? 'Saving…' : 'Update'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => openManifest(selected)} className={mBtnGhost}>
                    <ClipboardList className="h-4 w-4" /> Manifest
                  </button>
                  <button type="button" onClick={() => openSeats(selected)} className={mBtn}>
                    <Users className="h-4 w-4" /> Seat map
                  </button>
                </div>
              </>
            )}

            {mode === 'manifest' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Passenger manifest</p>
                  <button type="button" onClick={() => setMode('detail')} className="text-xs font-semibold text-[#0B1F3A] underline-offset-2 hover:underline">
                    ← Back
                  </button>
                </div>
                {manifest === null ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-14 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
                    ))}
                  </div>
                ) : manifest.length === 0 ? (
                  <MEmpty icon={<ClipboardList className="h-7 w-7" />} title="No passengers yet" text="Confirmed and held seats will appear here." />
                ) : (
                  <div className="space-y-1.5">
                    {manifest.map((r) => (
                      <div key={`${r.seat_number}-${r.booking_ref}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-[11px] font-bold text-white">
                            {r.seat_number}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-slate-800">
                              {r.passenger_name || r.customer_name || '—'}
                              {r.passenger_gender === 'female' ? ' ♀' : r.passenger_gender === 'male' ? ' ♂' : ''}
                            </p>
                            <p className="truncate text-[10px] text-slate-400">
                              {r.customer_phone || '—'} · {r.booking_ref || '—'}
                            </p>
                          </div>
                        </div>
                        <MBadge tone={r.status === 'confirmed' ? 'green' : 'amber'}>{r.status === 'confirmed' ? 'Booked' : 'Held'}</MBadge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mode === 'seats' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Tap an available seat to block it, or a blocked seat to unblock</p>
                  <button type="button" onClick={() => setMode('detail')} className="shrink-0 text-xs font-semibold text-[#0B1F3A] underline-offset-2 hover:underline">
                    ← Back
                  </button>
                </div>
                {seatsLoading ? (
                  <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-slate-50" />
                ) : !layout ? (
                  <MEmpty title="No seat layout for this bus" text="Configure a layout for this bus in the desktop console." />
                ) : (
                  <>
                    <AdminSeatMap
                      layout={layout}
                      seats={seatInfo}
                      selected={tappedSeat ? [tappedSeat] : []}
                      onSeatClick={(seatNumber) => toggleBlockSeat(selected, seatNumber)}
                    />
                    {tappedSeat && seatInfo[tappedSeat]?.status === 'confirmed' && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <p className="font-bold text-slate-800">Seat {tappedSeat} — {seatInfo[tappedSeat].passenger_name || seatInfo[tappedSeat].customer_name || 'Passenger'}</p>
                        <p className="mt-0.5 text-slate-500">
                          {seatInfo[tappedSeat].customer_phone || '—'} · Booking {seatInfo[tappedSeat].booking_ref || '—'}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {seatInfo[tappedSeat].passenger_gender === 'female' ? 'Female passenger' : seatInfo[tappedSeat].passenger_gender === 'male' ? 'Male passenger' : 'Gender not specified'}
                        </p>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400">
                      {Object.values(seatInfo).filter((s) => s.status === 'confirmed').length} booked ·{' '}
                      {Object.values(seatInfo).filter((s) => s.status === 'blocked').length} blocked ·{' '}
                      {seatRes.filter((r) => r.status === 'held').length} held
                    </p>

                    {/* Confirm Block / Unblock Seat Popup */}
                    {confirmSeat && (
                      <div
                        className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
                        onMouseDown={(e) => e.target === e.currentTarget && setConfirmSeat(null)}
                      >
                        <div className="w-full max-w-xs space-y-4 rounded-3xl border border-[#BFDBF7] bg-white p-5 text-center shadow-2xl animate-fade-in">
                          <div
                            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-base font-extrabold text-white shadow-sm ${
                              confirmSeat.action === 'block' ? 'bg-red-600' : 'bg-[#1F7A8C]'
                            }`}
                          >
                            {confirmSeat.number}
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-[#022B3A]">
                              {confirmSeat.action === 'block'
                                ? `Block Seat ${confirmSeat.number}?`
                                : `Unblock Seat ${confirmSeat.number}?`}
                            </h4>
                            <p className="mt-1 text-xs text-slate-600">
                              {confirmSeat.action === 'block'
                                ? `Customers will not be able to book Seat ${confirmSeat.number} on this trip until you unblock it.`
                                : `Seat ${confirmSeat.number} will become available for customers to book again.`}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmSeat(null)}
                              className={mBtnGhost}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void executeSeatAction(selected, confirmSeat.number, confirmSeat.action)}
                              className={`inline-flex h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold text-white shadow-sm transition active:scale-[0.97] disabled:opacity-50 ${
                                confirmSeat.action === 'block'
                                  ? 'bg-red-600 hover:bg-red-700'
                                  : 'bg-[#1F7A8C] hover:bg-[#022B3A]'
                              }`}
                            >
                              {busy
                                ? 'Saving…'
                                : confirmSeat.action === 'block'
                                ? 'Block Seat'
                                : 'Unblock Seat'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
