import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Armchair, Ban, Unlock, Clock, UserCheck, Info } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import { AdminSeatMap, type AdminSeatInfo } from '../AdminSeatMap';
import { formatDateTime, tripStatusMeta, type AdminTrip } from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  NoticeBanner,
  Pill,
  btnDanger,
  btnPrimary,
  btnSecondary,
  selectCls,
} from '../adminUi';

interface ReservationRow {
  id: string;
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  price_lkr: number;
  expires_at: string | null;
  booking_id: string;
  bookings: {
    booking_ref: string;
    customer_name: string | null;
    customer_phone: string | null;
    customer_email: string | null;
    status: string;
    total_amount_lkr: number;
  } | null;
}

export function AdminSeats({ profile }: { profile: UserProfile }) {
  const [trips, setTrips] = useState<AdminTrip[]>([]);
  const [tripId, setTripId] = useState('');
  const [reservations, setReservations] = useState<ReservationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedSeat, setSelectedSeat] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canWrite = profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'staff';

  const loadTrips = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('trips')
      .select('id, route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, layout_config)')
      .order('departure_time', { ascending: false })
      .limit(200);
    if (err) setError(err.message);
    const list = (data || []) as unknown as AdminTrip[];
    setTrips(list);
    if (!tripId && list.length > 0) {
      const now = Date.now();
      const upcoming = [...list].reverse().find((t) => new Date(t.departure_time).getTime() >= now && t.status !== 'cancelled');
      setTripId((upcoming || list[0]).id);
    }
    if (!silent) setLoading(false);
  }, [tripId]);

  useEffect(() => {
    loadTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSeats = useCallback(async (id: string) => {
    if (!id) return;
    setSeatsLoading(true);
    const { data, error: err } = await supabase
      .from('seat_reservations')
      .select('id, seat_number, status, passenger_name, passenger_gender, price_lkr, expires_at, booking_id, bookings(booking_ref, customer_name, customer_phone, customer_email, status, total_amount_lkr)')
      .eq('trip_id', id)
      .in('status', ['held', 'confirmed']);
    if (err) setError(err.message);
    else setReservations((data || []) as unknown as ReservationRow[]);
    setSeatsLoading(false);
  }, []);

  useEffect(() => {
    if (tripId) {
      setSelectedSeat(null);
      loadSeats(tripId);
    }
  }, [tripId, loadSeats]);

  // Realtime updates for this trip's seats
  useEffect(() => {
    if (!tripId) return;
    const ch = supabase
      .channel(`admin-seat-mgmt-${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'seat_reservations', filter: `trip_id=eq.${tripId}` }, () => loadSeats(tripId))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` }, () => loadTrips(true))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [tripId, loadSeats, loadTrips]);

  const trip = useMemo(() => trips.find((t) => t.id === tripId) || null, [trips, tripId]);
  const layout = trip?.buses?.layout_config || null;

  const seatMap = useMemo(() => {
    const map: Record<string, AdminSeatInfo> = {};
    if (!trip) return map;
    for (const s of trip.blocked_seats || []) map[s] = { status: 'blocked' };
    for (const r of reservations) {
      const expired = r.status === 'held' && r.expires_at && new Date(r.expires_at).getTime() <= Date.now();
      if (expired) continue;
      map[r.seat_number] = {
        status: r.status === 'confirmed' ? 'confirmed' : 'held',
        passenger_name: r.passenger_name,
        passenger_gender: r.passenger_gender,
        booking_ref: r.bookings?.booking_ref,
        customer_name: r.bookings?.customer_name,
        customer_phone: r.bookings?.customer_phone,
        booking_status: r.bookings?.status,
        expires_at: r.expires_at,
      };
    }
    return map;
  }, [trip, reservations]);

  const stats = useMemo(() => {
    const total = layout?.seats?.length || 0;
    let booked = 0;
    let female = 0;
    let held = 0;
    let blocked = 0;
    let available = 0;
    for (const s of layout?.seats || []) {
      const info = seatMap[s.number];
      if (!info || info.status === 'available') available += 1;
      else if (info.status === 'confirmed') {
        booked += 1;
        if (info.passenger_gender === 'female') female += 1;
      } else if (info.status === 'held') held += 1;
      else if (info.status === 'blocked') blocked += 1;
    }
    return { total, booked, female, held, blocked, available };
  }, [layout, seatMap]);

  const selectedInfo = selectedSeat ? seatMap[selectedSeat] || ({ status: 'available' } as AdminSeatInfo) : null;
  const selectedReservation = selectedSeat ? reservations.find((r) => r.seat_number === selectedSeat) : null;

  const toggleBlock = async (seat: string) => {
    if (!trip || !canWrite) return;
    const info = seatMap[seat];
    if (info && (info.status === 'confirmed' || info.status === 'held')) {
      setError('This seat is currently booked or temporarily reserved and cannot be blocked.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const current = new Set(trip.blocked_seats || []);
    const wasBlocked = current.has(seat);
    if (wasBlocked) current.delete(seat);
    else current.add(seat);
    const arr = Array.from(current);
    const { error: err } = await supabase.from('trips').update({ blocked_seats: arr }).eq('id', trip.id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setTrips((prev) => prev.map((t) => (t.id === trip.id ? { ...t, blocked_seats: arr } : t)));
    setNotice(wasBlocked ? `Seat ${seat} unblocked.` : `Seat ${seat} blocked for this trip.`);
  };

  if (loading) {
    return <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Seat Management</h2>
          <p className="text-xs text-slate-500">Live seat map per trip — see booked, held and blocked seats, passenger info and block/unblock seats.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${selectCls} h-9 w-[320px] max-w-full text-xs`} value={tripId} onChange={(e) => setTripId(e.target.value)}>
            {trips.length === 0 && <option value="">No trips available</option>}
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.routes?.origin} → {t.routes?.destination} · {formatDateTime(t.departure_time)} · {t.buses?.registration_number} ({t.status})
              </option>
            ))}
          </select>
          <button type="button" onClick={() => { loadTrips(); if (tripId) loadSeats(tripId); }} className={btnSecondary}>
            <RefreshCw className={`h-3.5 w-3.5 ${seatsLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      {!trip ? (
        <Card padding="p-5"><EmptyState icon={<Armchair className="h-7 w-7" />} title="No trip selected" text="Create trips from Schedules & Trips to manage seats." /></Card>
      ) : !layout ? (
        <Card padding="p-5"><EmptyState icon={<Armchair className="h-7 w-7" />} title="This bus has no seat layout" text="Configure the bus seat layout in Buses first." /></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Pill label={`${trip.routes?.origin} → ${trip.routes?.destination}`} cls="border-slate-200 bg-white text-slate-700" />
            <Pill label={trip.buses?.name || 'Bus'} cls="border-slate-200 bg-white text-slate-700" />
            <Pill label={trip.buses?.registration_number || ''} cls="border-slate-200 bg-white text-slate-700" />
            <Pill label={formatDateTime(trip.departure_time)} cls="border-slate-200 bg-white text-slate-700" />
            <Pill label={tripStatusMeta(trip.status).label} cls={tripStatusMeta(trip.status).cls} />
            <Pill label={formatLkr(trip.price_lkr)} cls="border-slate-200 bg-white text-slate-700" />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Total seats</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{stats.total}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">Available</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700">{stats.available}</p>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-red-500">Booked</p>
              <p className="mt-1 text-xl font-extrabold text-red-700">{stats.booked}</p>
            </div>
            <div className="rounded-2xl border border-pink-200 bg-pink-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-pink-500">Female bookings</p>
              <p className="mt-1 text-xl font-extrabold text-pink-700">{stats.female}</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-600">Temporarily reserved</p>
              <p className="mt-1 text-xl font-extrabold text-amber-700">{stats.held}</p>
            </div>
            <div className="rounded-2xl border border-slate-300 bg-slate-100/70 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Blocked</p>
              <p className="mt-1 text-xl font-extrabold text-slate-700">{stats.blocked}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3" padding="p-4" title="Bus seat layout" subtitle="Click a seat to see passenger info or block/unblock it">
              {seatsLoading ? (
                <div className="py-16 text-center text-xs text-slate-500">Loading live seats…</div>
              ) : (
                <AdminSeatMap layout={layout} seats={seatMap} selected={selectedSeat ? [selectedSeat] : []} onSeatClick={(s) => setSelectedSeat(s)} />
              )}
            </Card>

            <div className="space-y-4 lg:col-span-2">
              <Card padding="p-4" title="Seat details" subtitle={selectedSeat ? `Seat ${selectedSeat}` : 'Select a seat on the map'}>
                {!selectedSeat || !selectedInfo ? (
                  <EmptyState icon={<Info className="h-6 w-6" />} title="No seat selected" text="Click any seat on the seat map to view its status and passenger information." />
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0B1F3A] text-lg font-extrabold text-white">{selectedSeat}</div>
                      <div>
                        <Pill
                          label={
                            selectedInfo.status === 'available'
                              ? 'Available'
                              : selectedInfo.status === 'blocked'
                                ? 'Blocked'
                                : selectedInfo.status === 'held'
                                  ? 'Temporarily reserved'
                                  : selectedInfo.passenger_gender === 'female'
                                    ? 'Booked — Female passenger'
                                    : 'Booked — Male passenger'
                          }
                          cls={
                            selectedInfo.status === 'available'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : selectedInfo.status === 'blocked'
                                ? 'border-slate-300 bg-slate-100 text-slate-600'
                                : selectedInfo.status === 'held'
                                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                                  : selectedInfo.passenger_gender === 'female'
                                    ? 'border-pink-200 bg-pink-50 text-pink-700'
                                    : 'border-red-200 bg-red-50 text-red-700'
                          }
                        />
                        {selectedInfo.status === 'held' && selectedInfo.expires_at && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
                            <Clock className="h-3 w-3" /> Expires {formatDateTime(selectedInfo.expires_at)}
                          </p>
                        )}
                      </div>
                    </div>

                    {(selectedInfo.status === 'confirmed' || selectedInfo.status === 'held') && (
                      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Passenger</span><span className="font-semibold text-slate-800">{selectedInfo.passenger_name || '—'}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Gender</span><span className="font-semibold capitalize text-slate-800">{selectedInfo.passenger_gender || 'Not specified'}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Booking</span><span className="font-semibold text-slate-800">{selectedInfo.booking_ref || '—'}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Customer</span><span className="font-semibold text-slate-800">{selectedInfo.customer_name || '—'}</span></div>
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Phone</span><span className="font-semibold text-slate-800">{selectedInfo.customer_phone || '—'}</span></div>
                        {selectedReservation && (
                          <div className="flex justify-between gap-2"><span className="text-slate-500">Seat fare</span><span className="font-semibold text-slate-800">{formatLkr(selectedReservation.price_lkr)}</span></div>
                        )}
                        {selectedReservation?.bookings && (
                          <div className="flex justify-between gap-2"><span className="text-slate-500">Booking total</span><span className="font-semibold text-slate-800">{formatLkr(selectedReservation.bookings.total_amount_lkr)}</span></div>
                        )}
                      </div>
                    )}

                    {canWrite && (selectedInfo.status === 'available' || selectedInfo.status === 'blocked') && (
                      selectedInfo.status === 'blocked' ? (
                        <button type="button" onClick={() => toggleBlock(selectedSeat)} disabled={busy} className={btnPrimary}>
                          <Unlock className="h-3.5 w-3.5" /> Unblock seat {selectedSeat}
                        </button>
                      ) : (
                        <button type="button" onClick={() => toggleBlock(selectedSeat)} disabled={busy} className={btnDanger}>
                          <Ban className="h-3.5 w-3.5" /> Block seat {selectedSeat}
                        </button>
                      )
                    )}
                    {(selectedInfo.status === 'confirmed' || selectedInfo.status === 'held') && (
                      <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                        Booked and reserved seats cannot be blocked. Cancel the booking to release the seat.
                      </p>
                    )}
                  </div>
                )}
              </Card>

              <Card padding="p-4" title="Passengers on this trip" subtitle={`${reservations.filter((r) => !(r.status === 'held' && r.expires_at && new Date(r.expires_at).getTime() <= Date.now())).length} active seat(s)`}>
                {reservations.length === 0 ? (
                  <EmptyState icon={<UserCheck className="h-6 w-6" />} title="No bookings on this trip yet" />
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {[...reservations]
                      .sort((a, b) => {
                        const na = Number(a.seat_number);
                        const nb = Number(b.seat_number);
                        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
                        return a.seat_number.localeCompare(b.seat_number);
                      })
                      .map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedSeat(r.seat_number)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs transition hover:border-slate-300"
                        >
                          <span className="flex items-center gap-2">
                            <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-[11px] font-bold text-white ${r.status === 'confirmed' ? (r.passenger_gender === 'female' ? 'bg-pink-500' : 'bg-red-500') : 'bg-amber-500'}`}>{r.seat_number}</span>
                            <span>
                              <span className="block font-semibold text-slate-800">{r.passenger_name || r.bookings?.customer_name || 'Passenger'}</span>
                              <span className="block text-[10px] text-slate-400">{r.bookings?.booking_ref} · {r.bookings?.customer_phone || '—'}</span>
                            </span>
                          </span>
                          <Pill
                            label={r.status === 'confirmed' ? 'Booked' : 'Held'}
                            cls={r.status === 'confirmed' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}
                          />
                        </button>
                      ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
