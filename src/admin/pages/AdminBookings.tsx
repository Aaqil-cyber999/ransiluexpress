import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Eye,
  Printer,
  Download,
  Ban,
  RotateCcw,
  Search,
  Ticket,
  Wallet,
  History,
  Users,
  CalendarClock,
  QrCode,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatLkr } from '../../lib/format';
import type { BusLayoutConfig, UserProfile } from '../../types/booking';
import { AdminSeatMap, type AdminSeatInfo } from '../AdminSeatMap';
import { TicketScannerModal } from '../../components/TicketScannerModal';
import { downloadSlimTicket, type SlimTicketData } from '../../lib/slimTicket';
import {
  bookingStatusMeta,
  bookingToTicketData,
  buildTicketHtml,
  formatDateTime,
  paymentStatusMeta,
  printHtml,
  providerLabel,
  type AdminBooking,
} from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  NoticeBanner,
  Pill,
  btnDanger,
  btnIcon,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../adminUi';

interface TripOption {
  id: string;
  route_id: string;
  departure_time: string;
  price_lkr: number;
  service_fee_lkr: number;
  status: string;
  blocked_seats: string[] | null;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string; total_seats: number; layout_config: BusLayoutConfig | null } | null;
}

interface ActiveReservation {
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  expires_at: string | null;
  booking_id: string;
  bookings: { booking_ref: string; customer_name: string | null; customer_phone: string | null; status: string } | null;
}

interface HistoryRow {
  id: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  created_at: string;
}

const BOOKING_SELECT =
  'id, booking_ref, trip_id, user_id, customer_name, customer_phone, customer_email, boarding_stop, dropping_stop, subtotal_lkr, service_fee_lkr, total_amount_lkr, status, payment_method, hold_expires_at, confirmed_at, cancelled_at, cancellation_reason, created_at, reschedule_count, trips!bookings_trip_id_fkey(id, route_id, departure_time, arrival_time, price_lkr, status, routes(origin, destination), buses(name, registration_number, layout_config)), seat_reservations(seat_number, status, passenger_name, passenger_gender, price_lkr), payments(id, booking_id, provider, provider_tx_id, amount_lkr, currency, status, verified_at, created_at, raw_payload)';

function toSlimTicket(b: AdminBooking): SlimTicketData {
  return {
    booking_ref: b.booking_ref,
    status: b.status,
    customer_name: b.customer_name || 'Passenger',
    customer_phone: b.customer_phone,
    boarding_stop: b.boarding_stop || null,
    dropping_stop: b.dropping_stop || null,
    subtotal_lkr: b.subtotal_lkr,
    service_fee_lkr: b.service_fee_lkr,
    total_amount_lkr: b.total_amount_lkr,
    trip: {
      departure_time: b.trips?.departure_time || b.created_at,
      origin: b.trips?.routes?.origin || '—',
      destination: b.trips?.routes?.destination || '—',
      bus_name: b.trips?.buses?.name || null,
      registration_number: b.trips?.buses?.registration_number || null,
    },
    seats: (b.seat_reservations || []).map((s) => ({
      seat_number: s.seat_number,
      passenger_name: s.passenger_name,
      passenger_gender: s.passenger_gender === 'male' || s.passenger_gender === 'female' ? s.passenger_gender : null,
      price_lkr: s.price_lkr,
      status: s.status,
    })),
  };
}

function paymentSummary(b: AdminBooking): { label: string; cls: string } {
  const pays = b.payments || [];
  if (pays.some((p) => p.status === 'verified')) {
    return { label: 'Paid', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  }
  if (pays.some((p) => p.status === 'refunded')) {
    return { label: 'Refunded', cls: 'border-purple-200 bg-purple-50 text-purple-700' };
  }
  return { label: 'Unpaid', cls: 'border-amber-200 bg-amber-50 text-amber-700' };
}

export function AdminBookings({ profile }: { profile: UserProfile }) {
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [payFilter, setPayFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Details
  const [details, setDetails] = useState<AdminBooking | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [payProvider, setPayProvider] = useState('cash');
  const [payRef, setPayRef] = useState('');

  // Cancel
  const [cancelTarget, setCancelTarget] = useState<AdminBooking | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  // Reschedule
  const [rescheduleTarget, setRescheduleTarget] = useState<AdminBooking | null>(null);
  const [rescheduleTrips, setRescheduleTrips] = useState<TripOption[]>([]);
  const [rescheduleTripId, setRescheduleTripId] = useState('');
  const [rescheduleBusy, setRescheduleBusy] = useState(false);
  const [rescheduleLoading, setRescheduleLoading] = useState(false);

  // Manual booking
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTrips, setManualTrips] = useState<TripOption[]>([]);
  const [manualTripId, setManualTripId] = useState('');
  const [manualReservations, setManualReservations] = useState<ActiveReservation[]>([]);
  const [manualSeatsLoading, setManualSeatsLoading] = useState(false);
  const [manualSelected, setManualSelected] = useState<string[]>([]);
  const [manualPax, setManualPax] = useState<Record<string, { name: string; gender: 'male' | 'female' }>>({});
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualMethod, setManualMethod] = useState('cash');
  const [manualPaid, setManualPaid] = useState(true);
  const [manualRef, setManualRef] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const canWrite = profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'staff';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('bookings')
      .select(BOOKING_SELECT)
      .order('created_at', { ascending: false })
      .limit(500);
    if (err) setError(err.message);
    else setBookings((data || []) as unknown as AdminBooking[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openDetails = async (b: AdminBooking) => {
    setDetails(b);
    setHistory(null);
    setPayProvider('cash');
    setPayRef('');
    const { data, error: err } = await supabase
      .from('booking_history')
      .select('id, from_status, to_status, note, created_at')
      .eq('booking_id', b.id)
      .order('created_at', { ascending: false });
    if (err) setHistory([]);
    else setHistory((data || []) as HistoryRow[]);
  };

  // ----- Cancel -----
  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('admin_cancel_booking', {
      p_booking_id: cancelTarget.id,
      p_reason: cancelReason.trim() || 'Cancelled by operator',
    });
    setCancelBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    const ref = cancelTarget.booking_ref;
    setCancelTarget(null);
    setCancelReason('');
    setNotice(`Booking ${ref} cancelled.`);
    if (details?.id === cancelTarget.id) setDetails(null);
    await load();
  };

  // ----- Reschedule -----
  const openReschedule = async (b: AdminBooking) => {
    setError(null);
    setRescheduleTarget(b);
    setRescheduleTripId('');
    setRescheduleTrips([]);
    setRescheduleLoading(true);
    const routeId = b.trips?.route_id;
    let q = supabase
      .from('trips')
      .select('id, route_id, departure_time, price_lkr, service_fee_lkr, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, layout_config)')
      .in('status', ['scheduled', 'boarding'])
      .gt('departure_time', new Date().toISOString())
      .order('departure_time', { ascending: true })
      .limit(100);
    if (routeId) q = q.eq('route_id', routeId);
    const { data, error: err } = await q;
    if (err) setError(err.message);
    const list = ((data || []) as unknown as TripOption[]).filter((t) => t.id !== b.trip_id);
    setRescheduleTrips(list);
    if (list.length > 0) setRescheduleTripId(list[0].id);
    setRescheduleLoading(false);
  };

  const handleReschedule = async () => {
    if (!rescheduleTarget || !rescheduleTripId) return;
    setRescheduleBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('admin_reschedule_booking', {
      p_booking_id: rescheduleTarget.id,
      p_new_trip_id: rescheduleTripId,
    });
    setRescheduleBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    const res = data as { booking_ref: string; total_amount_lkr: number };
    const ref = rescheduleTarget.booking_ref;
    setRescheduleTarget(null);
    setDetails(null);
    setNotice(`Booking ${ref} rescheduled. New total: ${formatLkr(res.total_amount_lkr)}.`);
    await load();
  };

  // ----- Payments -----
  const recordPayment = async (b: AdminBooking, provider: string, reference: string) => {
    setBusyId(b.id);
    setError(null);
    const { error: err } = await supabase.rpc('admin_record_payment', {
      p_booking_id: b.id,
      p_provider: provider,
      p_status: 'verified',
      p_amount_lkr: null,
      p_reference: reference,
    });
    setBusyId(null);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`Payment recorded for ${b.booking_ref}.`);
    setPayRef('');
    await load();
    setHistory(null);
    const rem = await supabase
      .from('bookings')
      .select(BOOKING_SELECT)
      .eq('id', b.id)
      .single();
    if (!rem.error && rem.data) setDetails(rem.data as unknown as AdminBooking);
  };

  const refundPayment = async (b: AdminBooking) => {
    if (!window.confirm(`Mark the payment for ${b.booking_ref} as refunded? This only tracks the refund; issue the money return separately.`)) return;
    setBusyId(b.id);
    setError(null);
    const { error: err } = await supabase.rpc('admin_record_payment', {
      p_booking_id: b.id,
      p_provider: 'refund',
      p_status: 'refunded',
      p_amount_lkr: null,
      p_reference: 'Refund issued from admin panel',
    });
    setBusyId(null);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`Refund recorded for ${b.booking_ref}.`);
    await load();
    const rem = await supabase.from('bookings').select(BOOKING_SELECT).eq('id', b.id).single();
    if (!rem.error && rem.data) setDetails(rem.data as unknown as AdminBooking);
  };

  // ----- Tickets -----
  const printTicket = (b: AdminBooking) => {
    printHtml(`Ticket ${b.booking_ref}`, buildTicketHtml(bookingToTicketData(b)));
  };
  const downloadTicket = async (b: AdminBooking) => {
    try {
      await downloadSlimTicket(toSlimTicket(b));
    } catch {
      window.alert('Could not download the ticket. Please try again.');
    }
  };

  // ----- Manual booking -----
  const openManual = async () => {
    setError(null);
    setNotice(null);
    setManualOpen(true);
    setManualTripId('');
    setManualSelected([]);
    setManualPax({});
    setManualReservations([]);
    setManualName('');
    setManualPhone('');
    setManualEmail('');
    setManualMethod('cash');
    setManualPaid(true);
    setManualRef('');
    const { data, error: err } = await supabase
      .from('trips')
      .select('id, route_id, departure_time, price_lkr, service_fee_lkr, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, layout_config)')
      .in('status', ['scheduled', 'boarding'])
      .gt('departure_time', new Date().toISOString())
      .order('departure_time', { ascending: true })
      .limit(100);
    if (err) setError(err.message);
    else setManualTrips((data || []) as unknown as TripOption[]);
  };

  const loadManualSeats = useCallback(async (tripId: string) => {
    if (!tripId) {
      setManualReservations([]);
      return;
    }
    setManualSeatsLoading(true);
    const { data, error: err } = await supabase
      .from('seat_reservations')
      .select('seat_number, status, passenger_name, passenger_gender, expires_at, booking_id, bookings(booking_ref, customer_name, customer_phone, status)')
      .eq('trip_id', tripId)
      .in('status', ['held', 'confirmed']);
    if (err) setError(err.message);
    else setManualReservations((data || []) as unknown as ActiveReservation[]);
    setManualSeatsLoading(false);
  }, []);

  useEffect(() => {
    if (manualOpen && manualTripId) {
      setManualSelected([]);
      setManualPax({});
      loadManualSeats(manualTripId);
    }
  }, [manualOpen, manualTripId, loadManualSeats]);

  const manualTrip = useMemo(() => manualTrips.find((t) => t.id === manualTripId) || null, [manualTrips, manualTripId]);

  const manualSeatMap = useMemo(() => {
    const map: Record<string, AdminSeatInfo> = {};
    if (!manualTrip) return map;
    for (const s of manualTrip.blocked_seats || []) map[s] = { status: 'blocked' };
    for (const r of manualReservations) {
      const expired = r.status === 'held' && r.expires_at && new Date(r.expires_at).getTime() <= Date.now();
      if (expired) continue;
      map[r.seat_number] = {
        status: r.status === 'confirmed' ? 'confirmed' : 'held',
        passenger_name: r.passenger_name,
        passenger_gender: r.passenger_gender,
        booking_ref: r.bookings?.booking_ref,
        customer_name: r.bookings?.customer_name,
        customer_phone: r.bookings?.customer_phone,
      };
    }
    return map;
  }, [manualTrip, manualReservations]);

  const toggleManualSeat = (seat: string) => {
    const info = manualSeatMap[seat];
    if (info && info.status !== 'available') return;
    setManualSelected((prev) => {
      if (prev.includes(seat)) {
        const next = prev.filter((s) => s !== seat);
        setManualPax((p) => {
          const copy = { ...p };
          delete copy[seat];
          return copy;
        });
        return next;
      }
      return [...prev, seat];
    });
  };

  const manualTotal = manualTrip ? (manualTrip.price_lkr + manualTrip.service_fee_lkr) * manualSelected.length : 0;

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTrip) {
      setError('Select a trip.');
      return;
    }
    if (manualName.trim().length < 2) {
      setError('Enter the customer name.');
      return;
    }
    if (manualPhone.trim().length < 7) {
      setError('Enter a valid phone number.');
      return;
    }
    if (manualSelected.length === 0) {
      setError('Select at least one seat from the seat map.');
      return;
    }
    setManualBusy(true);
    setError(null);
    const passengers = manualSelected.map((seat) => ({
      seat_number: seat,
      name: manualPax[seat]?.name?.trim() || manualName.trim(),
      gender: manualPax[seat]?.gender || 'male',
    }));
    const { data, error: err } = await supabase.rpc('admin_create_manual_booking', {
      p_trip_id: manualTrip.id,
      p_customer_name: manualName.trim(),
      p_customer_phone: manualPhone.trim(),
      p_customer_email: manualEmail.trim(),
      p_passengers: passengers,
      p_payment_method: manualMethod,
      p_paid: manualPaid,
      p_payment_ref: manualRef.trim(),
    });
    setManualBusy(false);
    if (err) {
      setError(err.message.replace(/^SEAT_UNAVAILABLE:\s*/, 'Seat already taken: ').replace(/^SEAT_BLOCKED:\s*/, 'Seat blocked: '));
      return;
    }
    const res = data as { booking_ref: string; total_amount_lkr: number };
    setManualOpen(false);
    setNotice(`Manual booking ${res.booking_ref} created — ${formatLkr(res.total_amount_lkr)} (${manualPaid ? 'paid' : 'payment pending'}).`);
    await load();
  };

  // ----- Filters -----
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter === 'confirmed' && b.status !== 'confirmed') return false;
      if (statusFilter === 'cancelled' && b.status !== 'cancelled') return false;
      if (statusFilter === 'other' && (b.status === 'confirmed' || b.status === 'cancelled')) return false;
      const pay = paymentSummary(b).label.toLowerCase();
      if (payFilter === 'paid' && pay !== 'paid') return false;
      if (payFilter === 'unpaid' && pay === 'paid') return false;
      if (!q) return true;
      return (
        b.booking_ref.toLowerCase().includes(q) ||
        (b.customer_phone || '').toLowerCase().includes(q) ||
        (b.customer_name || '').toLowerCase().includes(q)
      );
    });
  }, [bookings, search, statusFilter, payFilter]);

  const detailsPayment = details ? paymentSummary(details) : null;
  const detailsHasVerified = Boolean(details?.payments?.some((p) => p.status === 'verified'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Bookings</h2>
          <p className="text-xs text-slate-500">Every reservation — search by booking ID or phone, manage cancellations, reschedules and tickets.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setScanOpen(true)} className={btnSecondary}>
            <QrCode className="h-3.5 w-3.5" /> Scan QR
          </button>
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canWrite && (
            <button type="button" onClick={openManual} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" /> Create Manual Booking
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <Card padding="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${inputCls} pl-9`}
              placeholder="Search by booking ID or phone number…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className={`${selectCls} w-40`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
            <option value="other">Other (expired / pending)</option>
          </select>
          <select className={`${selectCls} w-36`} value={payFilter} onChange={(e) => setPayFilter(e.target.value)}>
            <option value="all">All payments</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
          </select>
          <span className="ml-auto text-xs font-medium text-slate-500">{filtered.length} of {bookings.length} bookings</span>
        </div>
      </Card>

      <Card padding="p-0">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5"><EmptyState icon={<Ticket className="h-7 w-7" />} title="No bookings found" text="Try a different search or filter." /></div>
        ) : (
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[1050px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Booking ID</th>
                  <th className="px-3 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 font-semibold">Phone</th>
                  <th className="px-3 py-3 font-semibold">Journey</th>
                  <th className="px-3 py-3 font-semibold">Travel date</th>
                  <th className="px-3 py-3 font-semibold">Seats</th>
                  <th className="px-3 py-3 font-semibold">Payment</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => {
                  const sm = bookingStatusMeta(b.status);
                  const pm = paymentSummary(b);
                  const seats = (b.seat_reservations || []).map((s) => s.seat_number);
                  const canReschedule = b.status === 'confirmed';
                  const canCancel = b.status !== 'cancelled' && b.status !== 'expired';
                  return (
                    <tr key={b.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="font-bold text-slate-800">{b.booking_ref}</p>
                        <p className="text-[10px] text-slate-400">{formatDateTime(b.created_at)}</p>
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-700">{b.customer_name || '—'}</td>
                      <td className="px-3 py-3 text-slate-600">{b.customer_phone || '—'}</td>
                      <td className="px-3 py-3 font-medium text-slate-700">
                        {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{b.trips ? formatDateTime(b.trips.departure_time) : '—'}</td>
                      <td className="px-3 py-3 text-slate-600">
                        <span className="font-semibold">{seats.length ? seats.join(', ') : '—'}</span>
                        {seats.length > 0 && <span className="block text-[10px] text-slate-400">{seats.length} seat{seats.length === 1 ? '' : 's'}</span>}
                      </td>
                      <td className="px-3 py-3"><Pill label={pm.label} cls={pm.cls} /></td>
                      <td className="px-3 py-3"><Pill label={sm.label} cls={sm.cls} /></td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => openDetails(b)} className={btnIcon} title="View booking details"><Eye className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => printTicket(b)} className={btnIcon} title="Print ticket"><Printer className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => downloadTicket(b)} className={btnIcon} title="Download ticket"><Download className="h-3.5 w-3.5" /></button>
                          {canWrite && (
                            <>
                              <button type="button" onClick={() => openReschedule(b)} disabled={!canReschedule} className={btnIcon} title={canReschedule ? 'Reschedule booking' : 'Only confirmed bookings can be rescheduled'}>
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => { setError(null); setCancelReason(''); setCancelTarget(b); }} disabled={!canCancel} className={`${btnIcon} hover:border-red-200 hover:bg-red-50 hover:text-red-600`} title={canCancel ? 'Cancel booking' : 'Already cancelled or expired'}>
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ---------- Details modal ---------- */}
      <Modal
        open={Boolean(details)}
        onClose={() => setDetails(null)}
        title={details ? `Booking ${details.booking_ref}` : 'Booking'}
        subtitle={details ? `${formatDateTime(details.created_at)} · ${details.trips?.routes?.origin || '—'} → ${details.trips?.routes?.destination || '—'}` : ''}
        size="lg"
        footer={
          details && (
            <>
              <button type="button" onClick={() => printTicket(details)} className={btnSecondary}><Printer className="h-3.5 w-3.5" /> Print ticket</button>
              <button type="button" onClick={() => downloadTicket(details)} className={btnSecondary}><Download className="h-3.5 w-3.5" /> Download ticket</button>
              {canWrite && details.status === 'confirmed' && (
                <button type="button" onClick={() => openReschedule(details)} className={btnSecondary}><RotateCcw className="h-3.5 w-3.5" /> Reschedule</button>
              )}
              {canWrite && details.status !== 'cancelled' && details.status !== 'expired' && (
                <button type="button" onClick={() => { setError(null); setCancelReason(''); setCancelTarget(details); }} className={btnDanger}><Ban className="h-3.5 w-3.5" /> Cancel booking</button>
              )}
            </>
          )
        }
      >
        {details && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label={bookingStatusMeta(details.status).label} cls={bookingStatusMeta(details.status).cls} />
              {detailsPayment && <Pill label={detailsPayment.label} cls={detailsPayment.cls} />}
              <Pill label={`Payment method: ${providerLabel(details.payment_method)}`} />
              {details.reschedule_count ? <Pill label={`Rescheduled ${details.reschedule_count}×`} cls="border-blue-200 bg-blue-50 text-blue-700" /> : null}
            </div>

            {details.status === 'cancelled' && details.cancelled_at && (
              <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
                Cancelled {formatDateTime(details.cancelled_at)} — {details.cancellation_reason || 'No reason given'}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Users className="h-3.5 w-3.5" /> Customer</p>
                <p className="mt-1.5 text-sm font-bold text-slate-800">{details.customer_name || '—'}</p>
                <p className="text-xs text-slate-600">{details.customer_phone || '—'}</p>
                <p className="text-xs text-slate-500">{details.customer_email || 'No email'}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><CalendarClock className="h-3.5 w-3.5" /> Journey</p>
                <p className="mt-1.5 text-sm font-bold text-slate-800">{details.trips?.routes?.origin} → {details.trips?.routes?.destination}</p>
                <p className="text-xs text-slate-600">{details.trips ? formatDateTime(details.trips.departure_time) : '—'}</p>
                <p className="text-xs text-slate-500">{details.trips?.buses?.name} · {details.trips?.buses?.registration_number}</p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Seats & passengers</p>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="px-3 py-2 font-semibold">Seat</th>
                      <th className="px-3 py-2 font-semibold">Passenger</th>
                      <th className="px-3 py-2 font-semibold">Gender</th>
                      <th className="px-3 py-2 font-semibold">Seat state</th>
                      <th className="px-3 py-2 font-semibold">Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details.seat_reservations || []).map((s) => (
                      <tr key={s.seat_number} className="border-b border-slate-50 last:border-0">
                        <td className="px-3 py-2 font-bold text-slate-800">{s.seat_number}</td>
                        <td className="px-3 py-2 text-slate-700">{s.passenger_name || '—'}</td>
                        <td className="px-3 py-2 text-slate-600">{s.passenger_gender || '—'}</td>
                        <td className="px-3 py-2 text-slate-600">{s.status}</td>
                        <td className="px-3 py-2 font-semibold text-slate-700">{formatLkr(s.price_lkr)}</td>
                      </tr>
                    ))}
                    {(details.seat_reservations || []).length === 0 && (
                      <tr><td colSpan={5} className="px-3 py-3 text-slate-400">No seats recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Wallet className="h-3.5 w-3.5" /> Payments</p>
                <p className="text-sm font-extrabold text-slate-900">{formatLkr(details.total_amount_lkr)}</p>
              </div>
              {(details.payments || []).length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {(details.payments || []).map((p) => {
                    const pm = paymentStatusMeta(p.status);
                    return (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                        <span className="font-semibold text-slate-700">{providerLabel(p.provider)} · {formatLkr(p.amount_lkr)}</span>
                        <span className="text-slate-500">{p.provider_tx_id || 'No reference'} · {p.verified_at ? formatDateTime(p.verified_at) : formatDateTime(p.created_at)}</span>
                        <Pill label={pm.label} cls={pm.cls} />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">No payment transactions recorded.</p>
              )}

              {canWrite && !detailsHasVerified && details.status !== 'cancelled' && details.status !== 'expired' && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-dashed border-slate-200 pt-3">
                  <Field label="Method">
                    <select className={`${selectCls} h-9 w-36 text-xs`} value={payProvider} onChange={(e) => setPayProvider(e.target.value)}>
                      <option value="cash">Cash</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="card">Card</option>
                      <option value="online">Online</option>
                    </select>
                  </Field>
                  <Field label="Reference (optional)">
                    <input className={`${inputCls} h-9 w-44 text-xs`} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Receipt / tx ref" />
                  </Field>
                  <button type="button" onClick={() => recordPayment(details, payProvider, payRef)} disabled={busyId === details.id} className={btnPrimary}>
                    {busyId === details.id ? 'Saving…' : 'Record full payment'}
                  </button>
                </div>
              )}
              {canWrite && detailsHasVerified && (
                <div className="mt-3 border-t border-dashed border-slate-200 pt-3">
                  <button type="button" onClick={() => refundPayment(details)} disabled={busyId === details.id} className={btnDanger}>
                    {busyId === details.id ? 'Working…' : 'Mark payment as refunded'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><History className="h-3.5 w-3.5" /> Booking history</p>
              {history === null ? (
                <p className="text-xs text-slate-400">Loading history…</p>
              ) : history.length === 0 ? (
                <p className="text-xs text-slate-400">No history entries.</p>
              ) : (
                <div className="space-y-1">
                  {history.map((h) => (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                      <span className="font-semibold text-slate-700">{h.from_status ? `${h.from_status} → ` : ''}{h.to_status}</span>
                      <span className="text-slate-500">{h.note || '—'}</span>
                      <span className="text-slate-400">{formatDateTime(h.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Cancel modal ---------- */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel booking"
        subtitle={cancelTarget ? `${cancelTarget.booking_ref} · ${cancelTarget.customer_name || '—'}` : ''}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setCancelTarget(null)} className={btnSecondary}>Keep booking</button>
            <button type="button" onClick={handleCancel} disabled={cancelBusy} className={btnDanger}>{cancelBusy ? 'Cancelling…' : 'Cancel booking'}</button>
          </>
        }
      >
        {cancelTarget && (
          <div className="space-y-3">
            <Field label="Cancellation reason">
              <input className={inputCls} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Customer request / bus breakdown" autoFocus />
            </Field>
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              Seats will be released immediately and the customer receives an in-app cancellation notice.
              {(cancelTarget.payments || []).some((p) => p.status === 'verified') &&
                ' This booking is already paid — remember to process a refund from the Payments page.'}
            </p>
          </div>
        )}
      </Modal>

      {/* ---------- Reschedule modal ---------- */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule booking"
        subtitle={rescheduleTarget ? `${rescheduleTarget.booking_ref} — current: ${formatDateTime(rescheduleTarget.trips?.departure_time || '')}` : ''}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setRescheduleTarget(null)} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={handleReschedule} disabled={rescheduleBusy || !rescheduleTripId} className={btnPrimary}>
              {rescheduleBusy ? 'Rescheduling…' : 'Move to selected trip'}
            </button>
          </>
        }
      >
        {rescheduleTarget && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Seats <strong>{(rescheduleTarget.seat_reservations || []).map((s) => s.seat_number).join(', ') || '—'}</strong> will be kept on the new trip. The new trip must be on the same route and have those seats free.
            </p>
            {rescheduleLoading ? (
              <p className="text-xs text-slate-500">Loading available trips…</p>
            ) : rescheduleTrips.length === 0 ? (
              <EmptyState title="No other upcoming trips" text="Schedule another trip on this route from Schedules & Trips first." />
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {rescheduleTrips.map((t) => (
                  <label key={t.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${rescheduleTripId === t.id ? 'border-[#0B1F3A] bg-slate-50 ring-1 ring-[#0B1F3A]' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <div className="flex items-center gap-2.5">
                      <input type="radio" name="reschedule-trip" checked={rescheduleTripId === t.id} onChange={() => setRescheduleTripId(t.id)} className="accent-[#0B1F3A]" />
                      <div>
                        <p className="font-bold text-slate-800">{formatDateTime(t.departure_time)}</p>
                        <p className="text-[11px] text-slate-500">{t.buses?.name} · {t.buses?.registration_number}</p>
                      </div>
                    </div>
                    <span className="font-semibold text-slate-700">{formatLkr(t.price_lkr + t.service_fee_lkr)}<span className="block text-[10px] font-normal text-slate-400">per seat</span></span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ---------- Manual booking modal ---------- */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Create manual booking"
        subtitle="Walk-in / phone booking — pick seats on the live seat map"
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setManualOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" form="manual-booking-form" className={btnPrimary} disabled={manualBusy}>
              {manualBusy ? 'Creating…' : `Confirm booking${manualSelected.length ? ` · ${formatLkr(manualTotal)}` : ''}`}
            </button>
          </>
        }
      >
        <form id="manual-booking-form" onSubmit={submitManual} className="grid gap-5 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-2">
            <Field label="Trip">
              <select className={selectCls} value={manualTripId} onChange={(e) => setManualTripId(e.target.value)}>
                <option value="">Select upcoming trip…</option>
                {manualTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.routes?.origin} → {t.routes?.destination} · {formatDateTime(t.departure_time)} · {t.buses?.registration_number}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Customer name">
                <input className={inputCls} value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Full name" />
              </Field>
              <Field label="Phone number">
                <input className={inputCls} value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} placeholder="077 123 4567" />
              </Field>
            </div>
            <Field label="Email (optional)">
              <input type="email" className={inputCls} value={manualEmail} onChange={(e) => setManualEmail(e.target.value)} placeholder="name@example.com" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Payment method">
                <select className={selectCls} value={manualMethod} onChange={(e) => setManualMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">Card</option>
                  <option value="online">Online</option>
                </select>
              </Field>
              <Field label="Payment state">
                <select className={selectCls} value={manualPaid ? 'paid' : 'unpaid'} onChange={(e) => setManualPaid(e.target.value === 'paid')}>
                  <option value="paid">Paid now</option>
                  <option value="unpaid">Pay later (unpaid)</option>
                </select>
              </Field>
            </div>
            {manualPaid && (
              <Field label="Payment reference (optional)">
                <input className={inputCls} value={manualRef} onChange={(e) => setManualRef(e.target.value)} placeholder="Receipt / transaction ref" />
              </Field>
            )}

            {manualSelected.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Passenger details ({manualSelected.length} seat{manualSelected.length === 1 ? '' : 's'})</p>
                {[...manualSelected].sort().map((seat) => (
                  <div key={seat} className="grid grid-cols-[44px_1fr_92px] items-center gap-2">
                    <span className="flex h-9 items-center justify-center rounded-lg bg-[#0B1F3A] text-xs font-bold text-white">{seat}</span>
                    <input
                      className={`${inputCls} h-9 text-xs`}
                      placeholder={manualName || 'Passenger name'}
                      value={manualPax[seat]?.name || ''}
                      onChange={(e) => setManualPax((p) => ({ ...p, [seat]: { name: e.target.value, gender: p[seat]?.gender || 'male' } }))}
                    />
                    <select
                      className={`${selectCls} h-9 text-xs`}
                      value={manualPax[seat]?.gender || 'male'}
                      onChange={(e) => setManualPax((p) => ({ ...p, [seat]: { name: p[seat]?.name || '', gender: e.target.value as 'male' | 'female' } }))}
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </div>
                ))}
                <p className="text-right text-xs font-bold text-slate-800">Total: {formatLkr(manualTotal)}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Select available seats (click to pick)</p>
            {!manualTrip ? (
              <EmptyState title="Select a trip" text="Choose an upcoming trip to load its bus seat layout." />
            ) : !manualTrip.buses?.layout_config ? (
              <EmptyState title="Bus has no seat layout" text="Configure the seat layout for this bus first." />
            ) : manualSeatsLoading ? (
              <div className="py-10 text-center text-xs text-slate-500">Loading live seat map…</div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <AdminSeatMap
                  layout={manualTrip.buses.layout_config}
                  seats={manualSeatMap}
                  selected={manualSelected}
                  onSeatClick={toggleManualSeat}
                />
                <p className="mt-2 text-center text-[11px] text-slate-500">
                  {manualSelected.length} selected · {formatLkr(manualTrip.price_lkr)} ticket + {formatLkr(manualTrip.service_fee_lkr)} fee per seat
                </p>
              </div>
            )}
          </div>
        </form>
      </Modal>

      <TicketScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  );
}
