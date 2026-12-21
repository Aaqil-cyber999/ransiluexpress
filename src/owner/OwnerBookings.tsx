import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bus,
  CalendarClock,
  CalendarDays,
  Download,
  Phone,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Ticket,
  Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLkr } from '../lib/format';
import type { UserProfile } from '../types/booking';
import {
  bookingStatusMeta,
  formatDateTime,
  paymentStatusMeta,
  providerLabel,
  type AdminBooking,
} from '../admin/adminUtils';
import { downloadSlimTicket, printSlimTicket, slimTicketFromBooking } from '../lib/slimTicket';
import {
  MBadge,
  MChip,
  MEmpty,
  MError,
  MNotice,
  MSectionTitle,
  MRefresh,
  MSkeleton,
  Sheet,
  mBtn,
  mBtnDanger,
  mBtnGhost,
  mBtnSmallGhost,
  mCard,
  mInput,
  mLabel,
  mSelect,
} from './OwnerUi';
import { RouteChooserSheet, RouteSwitcher, corridorForRoute, corridorTitle, type CorridorId } from './OwnerRoute';
import { exportConductorCsv, printConductorSheet, type ConductorRow } from './conductorExport';
import { TicketScannerModal } from '../components/TicketScannerModal';

const BOOKING_SELECT =
  'id, booking_ref, trip_id, user_id, customer_name, customer_phone, customer_email, subtotal_lkr, service_fee_lkr, total_amount_lkr, status, payment_method, hold_expires_at, confirmed_at, cancelled_at, cancellation_reason, created_at, trips!bookings_trip_id_fkey(id, route_id, departure_time, arrival_time, price_lkr, status, routes(origin, destination), buses(name, registration_number)), seat_reservations(seat_number, status, passenger_name, passenger_gender, price_lkr), payments(id, booking_id, provider, provider_tx_id, amount_lkr, currency, status, verified_at, created_at)';

type FilterId = 'all' | 'confirmed' | 'paid' | 'unpaid' | 'cancelled';

function colomboYmd(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function niceDayLabel(ymd: string): string {
  if (!ymd || ymd === 'unknown') return 'Unscheduled';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: 'Asia/Colombo',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

interface RescheduleTrip {
  id: string;
  departure_time: string;
  price_lkr: number;
  status: string;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string } | null;
}

function payState(b: AdminBooking): 'paid' | 'refunded' | 'unpaid' {
  const pays = b.payments || [];
  if (pays.some((p) => p.status === 'verified')) return 'paid';
  if (pays.some((p) => p.status === 'refunded')) return 'refunded';
  return 'unpaid';
}

export function OwnerBookings({ profile }: { profile: UserProfile }) {
  void profile;
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [corridor, setCorridor] = useState<CorridorId | null>(null);
  const [dateFilter, setDateFilter] = useState('');
  const [busFilter, setBusFilter] = useState('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportTripId, setExportTripId] = useState('');
  const [scanOpen, setScanOpen] = useState(false);

  const [sheetId, setSheetId] = useState<string | null>(null);
  const [mode, setMode] = useState<'detail' | 'pay' | 'cancel' | 'reschedule'>('detail');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [payProvider, setPayProvider] = useState('cash');
  const [payRef, setPayRef] = useState('');
  const [cancelReason, setCancelReason] = useState('Cancelled by operator');
  const [newTrips, setNewTrips] = useState<RescheduleTrip[]>([]);
  const [newTripId, setNewTripId] = useState('');
  const [tripsLoading, setTripsLoading] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    const { data, error: dbError } = await supabase
      .from('bookings')
      .select(BOOKING_SELECT)
      .order('created_at', { ascending: false })
      .limit(150);
    if (dbError) setError(dbError.message);
    else setBookings((data || []) as unknown as AdminBooking[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('mobile-admin-bookings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const corridorBookings = useMemo(
    () =>
      corridor
        ? bookings.filter((b) => corridorForRoute(b.trips?.routes?.origin, b.trips?.routes?.destination) === corridor)
        : bookings,
    [bookings, corridor]
  );

  const busOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of corridorBookings) {
      const bus = b.trips?.buses;
      if (!bus?.name) continue;
      const key = `${bus.name} (${bus.registration_number})`;
      map.set(key, key);
    }
    return Array.from(map.values()).sort();
  }, [corridorBookings]);

  const todayYmd = useMemo(() => colomboYmd(new Date().toISOString()), []);
  const tomorrowYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return colomboYmd(d.toISOString());
  }, []);

  const stats = useMemo(() => {
    let today = 0;
    let upcoming = 0;
    let unpaid = 0;
    const now = Date.now();
    for (const b of corridorBookings) {
      if (colomboYmd(b.created_at) === todayYmd) today += 1;
      if (b.status === 'confirmed' && b.trips && new Date(b.trips.departure_time).getTime() > now) upcoming += 1;
      if (b.status !== 'cancelled' && payState(b) === 'unpaid') unpaid += 1;
    }
    return { today, upcoming, unpaid };
  }, [corridorBookings, todayYmd]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return corridorBookings
      .filter((b) => {
        if (filter === 'confirmed') return b.status === 'confirmed';
        if (filter === 'paid') return b.status !== 'cancelled' && payState(b) === 'paid';
        if (filter === 'cancelled') return b.status === 'cancelled';
        if (filter === 'unpaid') return b.status !== 'cancelled' && payState(b) === 'unpaid';
        return true;
      })
      .filter((b) => {
        if (!dateFilter) return true;
        return colomboYmd(b.trips?.departure_time) === dateFilter;
      })
      .filter((b) => {
        if (busFilter === 'all') return true;
        const bus = b.trips?.buses;
        if (!bus?.name) return false;
        return `${bus.name} (${bus.registration_number})` === busFilter;
      })
      .filter((b) => {
        if (!q) return true;
        const seats = (b.seat_reservations || []).map((s) => s.seat_number).join(' ');
        const busText = b.trips?.buses ? `${b.trips.buses.name} ${b.trips.buses.registration_number}` : '';
        const routeText = b.trips?.routes ? `${b.trips.routes.origin} ${b.trips.routes.destination}` : '';
        return `${b.booking_ref} ${b.customer_name} ${b.customer_phone} ${seats} ${busText} ${routeText}`
          .toLowerCase()
          .includes(q);
      });
  }, [corridorBookings, search, filter, dateFilter, busFilter]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, AdminBooking[]>();
    for (const b of filtered) {
      const key = colomboYmd(b.trips?.departure_time) || 'unknown';
      const arr = groups.get(key) || [];
      arr.push(b);
      groups.set(key, arr);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ymd, items]) => ({
        ymd,
        label:
          ymd === todayYmd
            ? `Today · ${niceDayLabel(ymd)}`
            : ymd === tomorrowYmd
            ? `Tomorrow · ${niceDayLabel(ymd)}`
            : niceDayLabel(ymd),
        items: items.sort(
          (a, b) =>
            new Date(b.trips?.departure_time || b.created_at).getTime() -
            new Date(a.trips?.departure_time || a.created_at).getTime()
        ),
        totalLkr: items
          .filter((i) => i.status !== 'cancelled')
          .reduce((sum, i) => sum + (Number(i.total_amount_lkr) || 0), 0),
      }));
  }, [filtered, todayYmd, tomorrowYmd]);

  const hasActiveFilters = Boolean(search || filter !== 'all' || dateFilter || busFilter !== 'all' || corridor);

  const resetAllFilters = () => {
    setSearch('');
    setFilter('all');
    setDateFilter('');
    setBusFilter('all');
    setCorridor(null);
  };

  interface ExportGroup {
    tripId: string;
    route: string;
    departureTime: string;
    bus: string;
    rows: ConductorRow[];
  }

  const exportGroups = useMemo<ExportGroup[]>(() => {
    const map = new Map<string, ExportGroup>();
    for (const b of corridorBookings) {
      if (b.status === 'cancelled' || b.status === 'expired') continue;
      const trip = b.trips;
      if (!trip?.id) continue;
      let group = map.get(trip.id);
      if (!group) {
        group = {
          tripId: trip.id,
          route: trip.routes ? `${trip.routes.origin} → ${trip.routes.destination}` : '—',
          departureTime: trip.departure_time,
          bus: trip.buses ? `${trip.buses.name} (${trip.buses.registration_number})` : '—',
          rows: [],
        };
        map.set(trip.id, group);
      }
      const seats = b.seat_reservations || [];
      const active = seats.filter((s) => s.status === 'confirmed' || s.status === 'held');
      const use = active.length > 0 ? active : seats;
      const ps = payState(b);
      const payment = ps === 'paid' ? 'Paid' : ps === 'refunded' ? 'Refunded' : 'Unpaid';
      if (use.length === 0) {
        group.rows.push({
          seat: '—',
          passenger: b.customer_name || '—',
          phone: b.customer_phone || '—',
          ref: b.booking_ref,
          payment,
        });
      } else {
        for (const s of use) {
          group.rows.push({
            seat: s.seat_number,
            passenger: s.passenger_name || b.customer_name || '—',
            phone: b.customer_phone || '—',
            ref: b.booking_ref,
            payment,
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.departureTime).getTime() - new Date(b.departureTime).getTime()
    );
  }, [corridorBookings]);

  const exportGroup = useMemo(
    () => exportGroups.find((g) => g.tripId === exportTripId) || null,
    [exportGroups, exportTripId]
  );

  const selected = useMemo(() => corridorBookings.find((b) => b.id === sheetId) || null, [corridorBookings, sheetId]);

  const openExport = () => {
    const now = Date.now();
    const next = exportGroups.find((g) => new Date(g.departureTime).getTime() >= now) || exportGroups[0];
    setExportTripId(next?.tripId || '');
    setExportOpen(true);
  };

  const openBooking = (b: AdminBooking) => {
    setSheetId(b.id);
    setMode('detail');
    setActionError(null);
    setNotice(null);
    setPayProvider('cash');
    setPayRef('');
    setCancelReason('Cancelled by operator');
    setNewTripId('');
  };

  const closeSheet = () => {
    setSheetId(null);
    setMode('detail');
    setActionError(null);
  };

  const openReschedule = async () => {
    if (!selected?.trips?.route_id) {
      setActionError('This booking has no route information to reschedule.');
      return;
    }
    setMode('reschedule');
    setActionError(null);
    setTripsLoading(true);
    const { data, error: dbError } = await supabase
      .from('trips')
      .select('id, departure_time, price_lkr, status, routes(origin, destination), buses(name, registration_number)')
      .eq('route_id', selected.trips.route_id)
      .gte('departure_time', new Date().toISOString())
      .in('status', ['scheduled', 'boarding'])
      .neq('id', selected.trip_id)
      .order('departure_time', { ascending: true })
      .limit(20);
    setTripsLoading(false);
    if (dbError) {
      setActionError(dbError.message);
      setNewTrips([]);
      return;
    }
    setNewTrips((data || []) as unknown as RescheduleTrip[]);
  };

  const recordPayment = async () => {
    if (!selected) return;
    setBusy(true);
    setActionError(null);
    const { error: rpcError } = await supabase.rpc('admin_record_payment', {
      p_booking_id: selected.id,
      p_provider: payProvider,
      p_status: 'verified',
      p_amount_lkr: selected.total_amount_lkr,
      p_reference: payRef.trim(),
    });
    setBusy(false);
    if (rpcError) {
      setActionError(rpcError.message);
      return;
    }
    setNotice(`Payment of ${formatLkr(selected.total_amount_lkr)} recorded as verified for ${selected.booking_ref}.`);
    setMode('detail');
    await load(true);
  };

  const cancelBooking = async () => {
    if (!selected) return;
    setBusy(true);
    setActionError(null);
    const { error: rpcError } = await supabase.rpc('admin_cancel_booking', {
      p_booking_id: selected.id,
      p_reason: cancelReason.trim() || 'Cancelled by operator',
    });
    setBusy(false);
    if (rpcError) {
      setActionError(rpcError.message);
      return;
    }
    setNotice(`Booking ${selected.booking_ref} cancelled.`);
    setMode('detail');
    await load(true);
  };

  const rescheduleBooking = async () => {
    if (!selected) return;
    if (!newTripId) {
      setActionError('Choose a new trip first.');
      return;
    }
    setBusy(true);
    setActionError(null);
    const { error: rpcError } = await supabase.rpc('admin_reschedule_booking', {
      p_booking_id: selected.id,
      p_new_trip_id: newTripId,
    });
    setBusy(false);
    if (rpcError) {
      setActionError(rpcError.message);
      return;
    }
    setNotice(`Booking ${selected.booking_ref} rescheduled.`);
    setMode('detail');
    await load(true);
  };

  const ticketActions = async (b: AdminBooking, kind: 'print' | 'download') => {
    try {
      const data = slimTicketFromBooking(b);
      if (kind === 'print') printSlimTicket(data);
      else await downloadSlimTicket(data);
    } catch {
      setActionError('Unable to build the ticket for this booking.');
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Route Switcher + All Routes */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <MChip active={corridor === null} onClick={() => setCorridor(null)}>
            All Routes ({bookings.length})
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
              closeSheet();
            }}
          />
        )}
      </div>

      {/* Quick summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">Today</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{stats.today}</p>
          <p className="text-[10px] text-[#022B3A]/60">new bookings</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">Upcoming</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#022B3A]">{stats.upcoming}</p>
          <p className="text-[10px] text-[#022B3A]/60">confirmed trips</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#1F7A8C]">Payment due</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-[#1F7A8C]">{stats.unpaid}</p>
          <p className="text-[10px] text-[#022B3A]/60">unpaid bookings</p>
        </div>
      </div>

      {/* Organized Search, Date & Bus Filter Card */}
      <div className={`${mCard} space-y-3`}>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1F7A8C]" />
            <input
              className={`${mInput} pl-10`}
              placeholder="Search ref, name, phone, seat or bus…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            aria-label="Scan ticket QR"
            title="Scan ticket QR"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#BFDBF7] bg-[#E1E5F2]/60 px-3 text-xs font-semibold text-[#022B3A] transition hover:bg-[#BFDBF7]/60 active:scale-95"
          >
            <QrCode className="h-4 w-4 text-[#1F7A8C]" />
            <span className="hidden sm:inline">Scan</span>
          </button>
          <button
            type="button"
            onClick={openExport}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] px-3.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-95"
          >
            <Download className="h-3.5 w-3.5 text-[#BFDBF7]" />
            <span className="hidden sm:inline">Sheet</span>
          </button>
          <MRefresh onClick={() => load(true)} busy={refreshing} />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
          {/* Journey Date filter */}
          <div>
            <label className={mLabel}>Journey Date</label>
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#1F7A8C]" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className={`${mInput} h-10 pl-8 text-xs`}
                />
              </div>
              <button
                type="button"
                onClick={() => setDateFilter(dateFilter === todayYmd ? '' : todayYmd)}
                className={`h-10 shrink-0 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                  dateFilter === todayYmd
                    ? 'border-[#1F7A8C] bg-[#1F7A8C] text-white'
                    : 'border-[#BFDBF7] bg-[#E1E5F2]/60 text-[#022B3A] hover:bg-[#BFDBF7]/60'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setDateFilter(dateFilter === tomorrowYmd ? '' : tomorrowYmd)}
                className={`h-10 shrink-0 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                  dateFilter === tomorrowYmd
                    ? 'border-[#1F7A8C] bg-[#1F7A8C] text-white'
                    : 'border-[#BFDBF7] bg-[#E1E5F2]/60 text-[#022B3A] hover:bg-[#BFDBF7]/60'
                }`}
              >
                Tmrw
              </button>
            </div>
          </div>

          {/* Bus Name dropdown */}
          <div>
            <label className={mLabel}>Bus Name</label>
            <div className="relative">
              <Bus className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#1F7A8C]" />
              <select
                value={busFilter}
                onChange={(e) => setBusFilter(e.target.value)}
                className={`${mSelect} h-10 pl-8 text-xs font-semibold`}
              >
                <option value="all">All Buses ({busOptions.length})</option>
                {busOptions.map((bus) => (
                  <option key={bus} value={bus}>
                    {bus}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Clear filters button */}
          {hasActiveFilters && (
            <div className="flex items-end">
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-1 rounded-xl border border-[#BFDBF7] bg-[#BFDBF7]/40 px-3 text-xs font-bold text-[#022B3A] hover:bg-[#BFDBF7]/70"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>

        {/* Status Chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              ['all', `All ${corridorBookings.length}`],
              ['confirmed', 'Confirmed'],
              ['paid', 'Paid'],
              ['unpaid', 'Unpaid'],
              ['cancelled', 'Cancelled'],
            ] as Array<[FilterId, string]>
          ).map(([id, label]) => (
            <MChip key={id} active={filter === id} onClick={() => setFilter(id)}>
              {label}
            </MChip>
          ))}
        </div>
      </div>

      <MError message={error} />
      <MNotice message={notice} />

      {loading ? (
        <MSkeleton />
      ) : groupedByDate.length === 0 ? (
        <MEmpty
          icon={<Ticket className="h-8 w-8" />}
          title="No bookings found"
          text="Try changing your date, bus name, route, or search filter."
        />
      ) : (
        <div className="space-y-5">
          {groupedByDate.map((group) => (
            <section key={group.ymd} className="space-y-2.5">
              {/* Day Group Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BFDBF7] bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] px-3.5 py-2 text-white shadow-2xs">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[#BFDBF7]" />
                  <h3 className="text-xs font-extrabold text-white">{group.label}</h3>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-[#E1E5F2]">
                    {group.items.length} booking{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <span className="text-xs font-extrabold text-[#BFDBF7]">{formatLkr(group.totalLkr)}</span>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {group.items.map((b) => {
                  const st = bookingStatusMeta(b.status);
                  const ps = payState(b);
                  const activeSeats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed');
                  const seats = (activeSeats.length > 0 ? activeSeats : b.seat_reservations || []).map((s) => s.seat_number);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => openBooking(b)}
                      className={`${mCard} block w-full text-left transition hover:border-[#1F7A8C] active:scale-[0.99]`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[13px] font-bold tracking-tight text-[#022B3A]">{b.booking_ref}</p>
                          <p className="mt-0.5 truncate text-xs font-semibold text-[#022B3A]">{b.customer_name || '—'}</p>
                          <p className="flex items-center gap-1 text-[11px] text-[#1F7A8C]">
                            <Phone className="h-3 w-3" /> {b.customer_phone || '—'}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${ps === 'paid' ? 'border-[#1F7A8C]/35 bg-[#BFDBF7]/45 text-[#022B3A]' : ps === 'refunded' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                            {ps === 'paid' ? 'Paid' : ps === 'refunded' ? 'Refunded' : 'Unpaid'}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E1E5F2] pt-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#022B3A]">
                            {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                          </p>
                          <p className="truncate text-[10px] font-semibold text-[#1F7A8C]">
                            <Bus className="mr-1 inline h-3 w-3 align-[-1px]" />
                            {b.trips?.buses ? `${b.trips.buses.name} (${b.trips.buses.registration_number})` : '—'}
                          </p>
                          <p className="text-[10px] text-[#022B3A]/60">{b.trips ? formatDateTime(b.trips.departure_time) : '—'}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[11px] font-bold text-[#1F7A8C]">Seats {seats.join(', ') || '—'}</p>
                          <p className="text-sm font-extrabold text-[#022B3A]">{formatLkr(b.total_amount_lkr)}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <RouteChooserSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(id) => {
          setCorridor(id);
          setPickerOpen(false);
        }}
      />

      {/* Booking detail / action sheet */}
      <Sheet
        open={Boolean(selected)}
        onClose={closeSheet}
        title={selected ? selected.booking_ref : ''}
        subtitle={selected ? `${selected.customer_name || '—'} · ${selected.customer_phone || '—'}` : undefined}
      >
        {selected && (
          <div className="space-y-4">
            <MError message={actionError} />

            {mode === 'detail' && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${bookingStatusMeta(selected.status).cls}`}>
                    {bookingStatusMeta(selected.status).label}
                  </span>
                  {(() => {
                    const ps = payState(selected);
                    return (
                      <MBadge tone={ps === 'paid' ? 'green' : ps === 'refunded' ? 'amber' : 'red'}>
                        {ps === 'paid' ? 'Paid' : ps === 'refunded' ? 'Refunded' : 'Unpaid'}
                      </MBadge>
                    );
                  })()}
                  <MBadge tone="slate">{providerLabel(selected.payment_method)}</MBadge>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Journey</p>
                  <p className="mt-1 text-sm font-extrabold text-slate-900">
                    {selected.trips?.routes ? `${selected.trips.routes.origin} → ${selected.trips.routes.destination}` : '—'}
                  </p>
                  <p className="text-xs text-slate-500">{selected.trips ? formatDateTime(selected.trips.departure_time) : '—'}</p>
                  {selected.trips?.buses && (
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {selected.trips.buses.name} · {selected.trips.buses.registration_number}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {(selected.seat_reservations || []).map((s) => (
                      <span key={s.seat_number} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700">
                        {s.seat_number}
                        {s.passenger_name ? ` · ${s.passenger_name}` : ''}
                        {s.passenger_gender === 'female' ? ' ♀' : s.passenger_gender === 'male' ? ' ♂' : ''}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Total</p>
                    <p className="mt-0.5 text-base font-extrabold text-slate-900">{formatLkr(selected.total_amount_lkr)}</p>
                    <p className="text-[10px] text-slate-400">Fare {formatLkr(selected.subtotal_lkr)} + fee {formatLkr(selected.service_fee_lkr)}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Booked</p>
                    <p className="mt-0.5 font-semibold text-slate-700">{formatDateTime(selected.created_at)}</p>
                    {selected.customer_email && <p className="truncate text-[10px] text-slate-400">{selected.customer_email}</p>}
                  </div>
                </div>

                {(selected.payments || []).length > 0 && (
                  <div>
                    <MSectionTitle title="Payments" />
                    <div className="space-y-1.5">
                      {(selected.payments || []).map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-700">{providerLabel(p.provider)} · {formatLkr(p.amount_lkr)}</p>
                            <p className="truncate text-[10px] text-slate-400">
                              {p.provider_tx_id ? `Ref ${p.provider_tx_id} · ` : ''}
                              {formatDateTime(p.verified_at || p.created_at)}
                            </p>
                          </div>
                          <span className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${paymentStatusMeta(p.status).cls}`}>
                            {paymentStatusMeta(p.status).label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selected.status === 'cancelled' && selected.cancellation_reason && (
                  <p className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                    Cancelled: {selected.cancellation_reason} ({formatDateTime(selected.cancelled_at)})
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => ticketActions(selected, 'print')} className={mBtnSmallGhost}>
                    <Printer className="h-3.5 w-3.5" /> Print ticket
                  </button>
                  <button type="button" onClick={() => ticketActions(selected, 'download')} className={mBtnSmallGhost}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                </div>

                {selected.status !== 'cancelled' && (
                  <div className="space-y-2">
                    {payState(selected) !== 'paid' && (
                      <button type="button" onClick={() => setMode('pay')} className={mBtn}>
                        <Wallet className="h-4 w-4" /> Record payment
                      </button>
                    )}
                    {selected.status === 'confirmed' && (
                      <button type="button" onClick={openReschedule} className={mBtnGhost}>
                        <CalendarClock className="h-4 w-4" /> Reschedule to another trip
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('cancel');
                        setActionError(null);
                      }}
                      className={mBtnDanger}
                    >
                      <Ban className="h-4 w-4" /> Cancel booking
                    </button>
                  </div>
                )}
              </>
            )}

            {mode === 'pay' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
                  Recording a received payment for <strong>{selected.booking_ref}</strong>. This is for cash / bank / card receipts collected by staff and is written to the audit log.
                </div>
                <div>
                  <label className={mLabel}>Amount</label>
                  <div className="flex h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-extrabold text-slate-900">
                    {formatLkr(selected.total_amount_lkr)}
                  </div>
                </div>
                <div>
                  <label className={mLabel}>Payment method</label>
                  <select className={mSelect} value={payProvider} onChange={(e) => setPayProvider(e.target.value)}>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="card">Card (counter)</option>
                  </select>
                </div>
                <div>
                  <label className={mLabel}>Reference (optional)</label>
                  <input className={mInput} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Receipt / slip number" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMode('detail')} className={mBtnGhost} disabled={busy}>
                    Back
                  </button>
                  <button type="button" onClick={recordPayment} className={mBtn} disabled={busy}>
                    {busy ? 'Saving…' : 'Mark as paid'}
                  </button>
                </div>
              </div>
            )}

            {mode === 'cancel' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11px] text-red-700">
                  This cancels booking <strong>{selected.booking_ref}</strong>, releases its seats and notifies the customer. This cannot be undone.
                </div>
                <div>
                  <label className={mLabel}>Reason</label>
                  <input className={mInput} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMode('detail')} className={mBtnGhost} disabled={busy}>
                    Back
                  </button>
                  <button type="button" onClick={cancelBooking} className={mBtnDanger} disabled={busy}>
                    {busy ? 'Cancelling…' : 'Confirm cancel'}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reschedule' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  Move <strong>{selected.booking_ref}</strong> to another upcoming trip on the same route. Seats move automatically if they are still free.
                </p>
                {tripsLoading ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-16 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
                    ))}
                  </div>
                ) : newTrips.length === 0 ? (
                  <MEmpty icon={<CalendarClock className="h-7 w-7" />} title="No other upcoming trips" text="There are no alternative scheduled trips on this route yet." />
                ) : (
                  <div className="space-y-2">
                    {newTrips.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setNewTripId(t.id)}
                        className={`block w-full rounded-xl border px-3.5 py-2.5 text-left text-xs transition active:scale-[0.99] ${
                          newTripId === t.id ? 'border-[#0B1F3A] bg-[#0B1F3A]/[0.04] ring-2 ring-[#0B1F3A]/15' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <p className="font-bold text-slate-800">
                          {t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip'}
                        </p>
                        <p className="text-[11px] text-slate-500">{formatDateTime(t.departure_time)}</p>
                        <p className="text-[11px] text-slate-400">
                          {t.buses?.name} · {t.buses?.registration_number} · {formatLkr(t.price_lkr)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMode('detail')} className={mBtnGhost} disabled={busy}>
                    Back
                  </button>
                  <button type="button" onClick={rescheduleBooking} className={mBtn} disabled={busy || !newTripId}>
                    {busy ? 'Moving…' : 'Confirm reschedule'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Sheet>

      {/* Export for conductor */}
      <Sheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export for conductor"
        subtitle={corridorTitle(corridor)}
      >
        {exportGroups.length === 0 ? (
          <MEmpty
            icon={<Download className="h-8 w-8" />}
            title="No bookings to export"
            text="Active bookings on this route will appear here as a compact conductor sheet."
          />
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Pick a trip — the sheet keeps only seat, passenger, phone, booking ref and payment. Print it or download a CSV.
            </p>
            <div className="space-y-2">
              {exportGroups.map((g) => {
                const active = exportTripId === g.tripId;
                const refs = new Set(g.rows.map((r) => r.ref)).size;
                return (
                  <button
                    key={g.tripId}
                    type="button"
                    onClick={() => setExportTripId(g.tripId)}
                    className={`block w-full rounded-xl border px-3.5 py-2.5 text-left text-xs transition active:scale-[0.99] ${
                      active ? 'border-[#0B1F3A] bg-[#0B1F3A]/[0.04] ring-2 ring-[#0B1F3A]/15' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <p className="font-bold text-slate-800">{g.route}</p>
                    <p className="text-[11px] text-slate-500">{formatDateTime(g.departureTime)}</p>
                    <p className="text-[11px] text-slate-400">
                      {refs} booking{refs === 1 ? '' : 's'} · {g.rows.length} seat{g.rows.length === 1 ? '' : 's'} · {g.bus}
                    </p>
                  </button>
                );
              })}
            </div>

            {exportGroup && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Preview · {exportGroup.rows.length} seat{exportGroup.rows.length === 1 ? '' : 's'}
                </p>
                <div className="space-y-1">
                  {exportGroup.rows.slice(0, 6).map((r, i) => (
                    <p key={`${r.ref}-${r.seat}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold text-slate-700">
                        {r.seat} · {r.passenger}
                      </span>
                      <span className={`shrink-0 font-semibold ${r.payment === 'Paid' ? 'text-emerald-600' : r.payment === 'Unpaid' ? 'text-red-600' : 'text-amber-600'}`}>
                        {r.payment}
                      </span>
                    </p>
                  ))}
                  {exportGroup.rows.length > 6 && (
                    <p className="text-[10px] text-slate-400">+{exportGroup.rows.length - 6} more</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => exportGroup && printConductorSheet(exportGroup)}
                disabled={!exportGroup}
                className={mBtnGhost}
              >
                <Printer className="h-4 w-4" /> Print
              </button>
              <button
                type="button"
                onClick={() => exportGroup && exportConductorCsv(exportGroup)}
                disabled={!exportGroup}
                className={mBtn}
              >
                <Download className="h-4 w-4" /> Download CSV
              </button>
            </div>
          </div>
        )}
      </Sheet>

      <TicketScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  );
}
