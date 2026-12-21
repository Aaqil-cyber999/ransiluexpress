import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  Download,
  Phone,
  Printer,
  QrCode,
  ScanLine,
  Search,
  Ticket,
  Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLkr } from '../lib/format';
import type { UserProfile } from '../types/booking';
import {
  bookingStatusMeta,
  bookingToTicketData,
  buildTicketDocument,
  buildTicketHtml,
  downloadHtml,
  formatDateTime,
  paymentStatusMeta,
  printHtml,
  providerLabel,
  type AdminBooking,
} from '../admin/adminUtils';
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

type FilterId = 'all' | 'confirmed' | 'cancelled' | 'unpaid';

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
  const [pickerOpen, setPickerOpen] = useState(true);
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
        : [],
    [bookings, corridor]
  );

  const stats = useMemo(() => {
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
    let today = 0;
    let upcoming = 0;
    let unpaid = 0;
    const now = Date.now();
    for (const b of corridorBookings) {
      if (new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(b.created_at)) === todayKey) today += 1;
      if (b.status === 'confirmed' && b.trips && new Date(b.trips.departure_time).getTime() > now) upcoming += 1;
      if (b.status !== 'cancelled' && payState(b) === 'unpaid') unpaid += 1;
    }
    return { today, upcoming, unpaid };
  }, [corridorBookings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return corridorBookings
      .filter((b) => {
        if (filter === 'confirmed') return b.status === 'confirmed';
        if (filter === 'cancelled') return b.status === 'cancelled';
        if (filter === 'unpaid') return b.status !== 'cancelled' && payState(b) === 'unpaid';
        return true;
      })
      .filter((b) => !q || `${b.booking_ref} ${b.customer_name} ${b.customer_phone}`.toLowerCase().includes(q));
  }, [corridorBookings, search, filter]);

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

  const ticketActions = (b: AdminBooking, kind: 'print' | 'download') => {
    try {
      const data = bookingToTicketData(b);
      if (kind === 'print') printHtml(`Ticket ${b.booking_ref}`, buildTicketHtml(data));
      else downloadHtml(`ticket-${b.booking_ref}.html`, buildTicketDocument(data));
    } catch {
      setActionError('Unable to build the ticket for this booking.');
    }
  };

  if (!corridor) {
    return (
      <div className="space-y-3.5">
        <MEmpty
          icon={<Ticket className="h-8 w-8" />}
          title="Choose a bus route"
          text="Pick Gampola ↔ Colombo or Kandy ↔ Colombo to see only that route's bookings."
        />
        <button type="button" onClick={() => setPickerOpen(true)} className={mBtn}>
          <Ticket className="h-4 w-4" /> Choose route
        </button>
        <button
          type="button"
          onClick={() => setScanOpen(true)}
          className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0B1F3A] transition hover:bg-slate-50 active:scale-95"
        >
          <ScanLine className="h-4 w-4" /> Scan Ticket QR
        </button>
        <TicketScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
        <RouteChooserSheet
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={(id) => {
            setCorridor(id);
            setPickerOpen(false);
            setFilter('all');
            setSearch('');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <RouteSwitcher
        value={corridor}
        onChange={(id) => {
          setCorridor(id);
          setSearch('');
          setFilter('all');
          closeSheet();
        }}
      />

      {/* Quick summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Today</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">{stats.today}</p>
          <p className="text-[10px] text-slate-400">new bookings</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Upcoming</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">{stats.upcoming}</p>
          <p className="text-[10px] text-slate-400">confirmed trips</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Payment due</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight text-amber-600">{stats.unpaid}</p>
          <p className="text-[10px] text-slate-400">unpaid bookings</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${mInput} pl-10`}
            placeholder="Search booking ID, name or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          type="button"
          onClick={() => setScanOpen(true)}
          aria-label="Scan ticket QR"
          title="Scan ticket QR"
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0B1F3A] transition hover:bg-slate-50 active:scale-95"
        >
          <QrCode className="h-4 w-4" />
          <span className="hidden sm:inline">Scan</span>
        </button>
        <button
          type="button"
          onClick={openExport}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white transition hover:bg-[#16325B] active:scale-95"
        >
          <Download className="h-3.5 w-3.5" /> Export
        </button>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {(
          [
            ['all', `All ${corridorBookings.length}`],
            ['confirmed', 'Confirmed'],
            ['cancelled', 'Cancelled'],
            ['unpaid', 'Unpaid'],
          ] as Array<[FilterId, string]>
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
          icon={<Ticket className="h-8 w-8" />}
          title="No bookings found"
          text={`No ${corridorTitle(corridor)} bookings match this filter or search.`}
        />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((b) => {
            const st = bookingStatusMeta(b.status);
            const ps = payState(b);
            const activeSeats = (b.seat_reservations || []).filter((s) => s.status === 'confirmed');
            const seats = (activeSeats.length > 0 ? activeSeats : b.seat_reservations || []).map((s) => s.seat_number);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => openBooking(b)}
                className={`${mCard} block w-full text-left transition active:scale-[0.99]`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[13px] font-bold tracking-tight text-slate-900">{b.booking_ref}</p>
                    <p className="mt-0.5 truncate text-xs font-semibold text-slate-700">{b.customer_name || '—'}</p>
                    <p className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Phone className="h-3 w-3" /> {b.customer_phone || '—'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${ps === 'paid' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : ps === 'refunded' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                      {ps === 'paid' ? 'Paid' : ps === 'refunded' ? 'Refunded' : 'Unpaid'}
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-700">
                      {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                    </p>
                    <p className="text-[11px] text-slate-400">{b.trips ? formatDateTime(b.trips.departure_time) : '—'}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-semibold text-slate-600">Seats {seats.join(', ') || '—'}</p>
                    <p className="text-sm font-extrabold text-slate-900">{formatLkr(b.total_amount_lkr)}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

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
