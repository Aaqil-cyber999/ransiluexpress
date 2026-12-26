import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, CalendarClock, ClipboardList, Ban, Pencil, Trash2, Printer } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../components/ConfirmModal';
import { formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import {
  colomboInputToIso,
  escapeHtml,
  formatDateTime,
  isoToColomboInput,
  printHtml,
  tripStatusMeta,
  type AdminBus,
  type AdminRoute,
  type AdminTrip,
} from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  NoticeBanner,
  Pill,
  btnPrimary,
  btnSecondary,
  btnDanger,
  inputCls,
  selectCls,
} from '../adminUi';

interface TripForm {
  id: string | null;
  route_id: string;
  bus_id: string;
  departure_time: string;
  arrival_time: string;
  price_lkr: string;
  service_fee_lkr: string;
  hold_duration_seconds: string;
  status: string;
}

interface ManifestRow {
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  booking_ref: string;
  customer_name: string | null;
  customer_phone: string | null;
  booking_status: string;
}

const TRIP_STATUSES = ['scheduled', 'boarding', 'departed', 'completed', 'cancelled'];

export function AdminTrips({ profile }: { profile: UserProfile }) {
  const confirm = useConfirm();
  const [trips, setTrips] = useState<AdminTrip[]>([]);
  const [routes, setRoutes] = useState<AdminRoute[]>([]);
  const [buses, setBuses] = useState<AdminBus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'upcoming' | 'all' | 'past'>('upcoming');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<TripForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [manifestTrip, setManifestTrip] = useState<AdminTrip | null>(null);
  const [manifestRows, setManifestRows] = useState<ManifestRow[] | null>(null);
  const [blockingTrip, setBlockingTrip] = useState<AdminTrip | null>(null);
  const [blockedText, setBlockedText] = useState('');

  const canWrite = profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'staff';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [tripsRes, routesRes, busesRes] = await Promise.all([
      supabase
        .from('trips')
        .select('id, route_id, bus_id, departure_time, arrival_time, price_lkr, service_fee_lkr, hold_duration_seconds, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats, layout_config)')
        .order('departure_time', { ascending: false })
        .limit(300),
      supabase.from('routes').select('id, origin, destination, distance_km, estimated_duration_mins, is_popular, is_active').order('origin'),
      supabase.from('buses').select('id, name, registration_number, bus_type, total_seats, amenities, image_url, layout_config, is_active').order('name'),
    ]);
    if (tripsRes.error) setError(tripsRes.error.message);
    else setTrips((tripsRes.data || []) as unknown as AdminTrip[]);
    if (routesRes.data) setRoutes(routesRes.data as AdminRoute[]);
    if (busesRes.data) setBuses(busesRes.data as AdminBus[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setError(null);
    setNotice(null);
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const defaultDep = isoToColomboInput(tomorrow).slice(0, 11) + '07:00';
    setForm({
      id: null,
      route_id: routes.find((r) => r.is_active)?.id || routes[0]?.id || '',
      bus_id: buses.find((b) => b.is_active)?.id || buses[0]?.id || '',
      departure_time: defaultDep,
      arrival_time: '',
      price_lkr: '1500',
      service_fee_lkr: '75',
      hold_duration_seconds: '600',
      status: 'scheduled',
    });
  };

  const openEdit = (t: AdminTrip) => {
    setError(null);
    setNotice(null);
    setForm({
      id: t.id,
      route_id: t.route_id,
      bus_id: t.bus_id,
      departure_time: isoToColomboInput(t.departure_time),
      arrival_time: t.arrival_time ? isoToColomboInput(t.arrival_time) : '',
      price_lkr: String(t.price_lkr),
      service_fee_lkr: String(t.service_fee_lkr),
      hold_duration_seconds: String(t.hold_duration_seconds ?? 600),
      status: t.status,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.route_id || !form.bus_id || !form.departure_time) {
      setError('Route, bus and departure time are required.');
      return;
    }
    const price = Number(form.price_lkr);
    const fee = Number(form.service_fee_lkr);
    if (!price || price <= 0) {
      setError('Enter a valid ticket price.');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      route_id: form.route_id,
      bus_id: form.bus_id,
      departure_time: colomboInputToIso(form.departure_time),
      arrival_time: form.arrival_time ? colomboInputToIso(form.arrival_time) : null,
      price_lkr: Math.round(price),
      service_fee_lkr: Math.round(fee || 0),
      hold_duration_seconds: Number(form.hold_duration_seconds) || 600,
      status: form.status,
    };
    const res = form.id
      ? await supabase.from('trips').update(payload).eq('id', form.id)
      : await supabase.from('trips').insert(payload);
    setSaving(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setForm(null);
    setNotice(form.id ? 'Trip updated.' : 'Trip scheduled.');
    load();
  };

  const changeStatus = async (trip: AdminTrip, status: string) => {
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.from('trips').update({ status }).eq('id', trip.id);
    if (err) setError(err.message);
    else {
      setNotice(`Trip status changed to ${status}.`);
      load();
    }
  };

  const handleDeleteTrip = async (trip: AdminTrip) => {
    setError(null);
    setNotice(null);
    const { count } = await supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('trip_id', trip.id);
    if ((count || 0) > 0) {
      setError(`This trip has ${count} booking(s). Cancel the trip instead of deleting it.`);
      return;
    }
    const ok = await confirm({
      title: 'Delete Trip?',
      message: 'Delete this scheduled trip permanently?',
      confirmText: 'Delete trip',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    const { error: err } = await supabase.from('trips').delete().eq('id', trip.id);
    if (err) setError(err.message);
    else {
      setNotice('Trip deleted.');
      load();
    }
  };

  const openManifest = async (trip: AdminTrip) => {
    setManifestTrip(trip);
    setManifestRows(null);
    const { data, error: err } = await supabase.rpc('admin_get_trip_manifest', { p_trip_id: trip.id });
    if (err) setError(err.message);
    setManifestRows((data as ManifestRow[]) || []);
  };

  const printManifest = () => {
    if (!manifestTrip || !manifestRows) return;
    const rows = manifestRows
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.seat_number)}</td><td>${escapeHtml(r.passenger_name || '—')}</td><td>${escapeHtml(r.passenger_gender || '—')}</td><td>${escapeHtml(r.booking_ref)}</td><td>${escapeHtml(r.customer_name || '—')}</td><td>${escapeHtml(r.customer_phone || '—')}</td><td>${escapeHtml(r.status)}</td></tr>`
      )
      .join('');
    printHtml(
      `Manifest ${manifestTrip.routes?.origin} → ${manifestTrip.routes?.destination}`,
      `<h1>Boarding Manifest — ${escapeHtml(manifestTrip.routes?.origin)} → ${escapeHtml(manifestTrip.routes?.destination)}</h1>
       <p class="muted">${escapeHtml(formatDateTime(manifestTrip.departure_time))} · ${escapeHtml(manifestTrip.buses?.name || '')} (${escapeHtml(manifestTrip.buses?.registration_number || '')})</p>
       <table><thead><tr><th>Seat</th><th>Passenger</th><th>Gender</th><th>Booking</th><th>Customer</th><th>Phone</th><th>State</th></tr></thead>
       <tbody>${rows || '<tr><td colspan="7">No passengers</td></tr>'}</tbody></table>`
    );
  };

  const openBlockEdit = (trip: AdminTrip) => {
    setBlockingTrip(trip);
    setBlockedText((trip.blocked_seats || []).join(', '));
  };

  const saveBlockedSeats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTrip) return;
    const seatsArr = Array.from(
      new Set(
        blockedText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    setError(null);
    const { error: err } = await supabase.from('trips').update({ blocked_seats: seatsArr }).eq('id', blockingTrip.id);
    if (err) setError(err.message);
    else {
      setBlockingTrip(null);
      setNotice(`Blocked seats updated (${seatsArr.length} seat${seatsArr.length === 1 ? '' : 's'}).`);
      load();
    }
  };

  const now = Date.now();
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const ts = new Date(t.departure_time).getTime();
      if (filter === 'upcoming' && ts < now) return false;
      if (filter === 'past' && ts >= now) return false;
      if (!q) return true;
      const hay = `${t.routes?.origin || ''} ${t.routes?.destination || ''} ${t.buses?.name || ''} ${t.buses?.registration_number || ''} ${t.status}`.toLowerCase();
      return hay.includes(q);
    });
  }, [trips, filter, search, now]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Schedules & Trips</h2>
          <p className="text-xs text-slate-500">Create departures, update trip status, view boarding manifests and block seats.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${selectCls} h-9 w-32 text-xs`} value={filter} onChange={(e) => setFilter(e.target.value as 'upcoming' | 'all' | 'past')}>
            <option value="upcoming">Upcoming</option>
            <option value="past">Past</option>
            <option value="all">All trips</option>
          </select>
          <input className={`${inputCls} h-9 w-44`} placeholder="Search route, bus…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canWrite && (
            <button type="button" onClick={openCreate} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" /> Schedule Trip
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <Card padding="p-0">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5"><EmptyState icon={<CalendarClock className="h-7 w-7" />} title="No trips found" text="Schedule a trip or change the filter." /></div>
        ) : (
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Journey</th>
                  <th className="px-3 py-3 font-semibold">Departure</th>
                  <th className="px-3 py-3 font-semibold">Bus</th>
                  <th className="px-3 py-3 font-semibold">Price</th>
                  <th className="px-3 py-3 font-semibold">Blocked</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => {
                  const sm = tripStatusMeta(t.status);
                  return (
                    <tr key={t.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="font-bold text-slate-800">{t.routes?.origin} → {t.routes?.destination}</p>
                        <p className="text-[10px] text-slate-400">{t.buses?.total_seats} seats</p>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{formatDateTime(t.departure_time)}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-700">{t.buses?.name}</p>
                        <p className="font-mono text-[10px] text-slate-400">{t.buses?.registration_number}</p>
                      </td>
                      <td className="px-3 py-3 font-semibold text-slate-700">{formatLkr(t.price_lkr)}<span className="block text-[10px] font-normal text-slate-400">+ fee {formatLkr(t.service_fee_lkr)}</span></td>
                      <td className="px-3 py-3 text-slate-600">{(t.blocked_seats || []).length || '—'}</td>
                      <td className="px-3 py-3">
                        <select
                          value={t.status}
                          onChange={(e) => changeStatus(t, e.target.value)}
                          className={`rounded-full border px-2 py-1 text-[11px] font-semibold focus:outline-none ${sm.cls}`}
                          title="Change trip status"
                        >
                          {TRIP_STATUSES.map((s) => <option key={s} value={s}>{tripStatusMeta(s).label}</option>)}
                        </select>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button type="button" onClick={() => openManifest(t)} className={btnSecondary} title="View boarding manifest">
                            <ClipboardList className="h-3.5 w-3.5" /> Manifest
                          </button>
                          {canWrite && (
                            <>
                              <button type="button" onClick={() => openBlockEdit(t)} className={btnSecondary} title="Block seats on this trip">
                                <Ban className="h-3.5 w-3.5" /> Block
                              </button>
                              <button type="button" onClick={() => openEdit(t)} className={btnSecondary} title="Edit trip">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => handleDeleteTrip(t)} className={btnDanger} title="Delete trip">
                                <Trash2 className="h-3.5 w-3.5" />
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

      {/* Trip create/edit modal */}
      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit trip' : 'Schedule new trip'}
        subtitle="Times are in Sri Lanka (Colombo) time"
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setForm(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" form="trip-form" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : form?.id ? 'Save changes' : 'Schedule trip'}</button>
          </>
        }
      >
        {form && (
          <form id="trip-form" onSubmit={handleSave} className="grid gap-3 sm:grid-cols-2">
            <Field label="Route" className="sm:col-span-2">
              <select className={selectCls} value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} required>
                <option value="">Select route…</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.origin} → {r.destination}</option>)}
              </select>
            </Field>
            <Field label="Bus" className="sm:col-span-2">
              <select className={selectCls} value={form.bus_id} onChange={(e) => setForm({ ...form, bus_id: e.target.value })} required>
                <option value="">Select bus…</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} · {b.registration_number} ({b.total_seats} seats){b.is_active ? '' : ' — inactive'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Departure (Colombo time)">
              <input type="datetime-local" className={inputCls} value={form.departure_time} onChange={(e) => setForm({ ...form, departure_time: e.target.value })} required />
            </Field>
            <Field label="Arrival (optional)">
              <input type="datetime-local" className={inputCls} value={form.arrival_time} onChange={(e) => setForm({ ...form, arrival_time: e.target.value })} />
            </Field>
            <Field label="Ticket price (LKR)">
              <input type="number" min={0} className={inputCls} value={form.price_lkr} onChange={(e) => setForm({ ...form, price_lkr: e.target.value })} required />
            </Field>
            <Field label="Service fee per seat (LKR)">
              <input type="number" min={0} className={inputCls} value={form.service_fee_lkr} onChange={(e) => setForm({ ...form, service_fee_lkr: e.target.value })} />
            </Field>
            <Field label="Seat hold duration (seconds)">
              <input type="number" min={60} className={inputCls} value={form.hold_duration_seconds} onChange={(e) => setForm({ ...form, hold_duration_seconds: e.target.value })} />
            </Field>
            <Field label="Status">
              <select className={selectCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {TRIP_STATUSES.map((s) => <option key={s} value={s}>{tripStatusMeta(s).label}</option>)}
              </select>
            </Field>
          </form>
        )}
      </Modal>

      {/* Manifest modal */}
      <Modal
        open={Boolean(manifestTrip)}
        onClose={() => setManifestTrip(null)}
        title="Boarding manifest"
        subtitle={manifestTrip ? `${manifestTrip.routes?.origin} → ${manifestTrip.routes?.destination} · ${formatDateTime(manifestTrip.departure_time)}` : ''}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setManifestTrip(null)} className={btnSecondary}>Close</button>
            <button type="button" onClick={printManifest} className={btnPrimary} disabled={!manifestRows}>
              <Printer className="h-3.5 w-3.5" /> Print manifest
            </button>
          </>
        }
      >
        {manifestRows === null ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading manifest…</div>
        ) : manifestRows.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-7 w-7" />} title="No passengers yet" text="Confirmed and active held seats will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-2 py-2 font-semibold">Seat</th>
                  <th className="px-2 py-2 font-semibold">Passenger</th>
                  <th className="px-2 py-2 font-semibold">Gender</th>
                  <th className="px-2 py-2 font-semibold">Booking</th>
                  <th className="px-2 py-2 font-semibold">Phone</th>
                  <th className="px-2 py-2 font-semibold">Seat state</th>
                </tr>
              </thead>
              <tbody>
                {manifestRows.map((r) => (
                  <tr key={`${r.seat_number}-${r.booking_ref}`} className="border-b border-slate-50 last:border-0">
                    <td className="px-2 py-2 font-bold text-slate-800">{r.seat_number}</td>
                    <td className="px-2 py-2 text-slate-700">{r.passenger_name || '—'}</td>
                    <td className="px-2 py-2 text-slate-600">{r.passenger_gender || '—'}</td>
                    <td className="px-2 py-2 font-semibold text-slate-700">{r.booking_ref}</td>
                    <td className="px-2 py-2 text-slate-600">{r.customer_phone || '—'}</td>
                    <td className="px-2 py-2">
                      <Pill
                        label={r.status === 'confirmed' ? 'Confirmed' : 'Held'}
                        cls={r.status === 'confirmed' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* Block seats modal */}
      <Modal
        open={Boolean(blockingTrip)}
        onClose={() => setBlockingTrip(null)}
        title="Block seats manually"
        subtitle={blockingTrip ? `${blockingTrip.routes?.origin} → ${blockingTrip.routes?.destination} · ${formatDateTime(blockingTrip.departure_time)}` : ''}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setBlockingTrip(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" form="block-form" className={btnPrimary}>Save blocked seats</button>
          </>
        }
      >
        <form id="block-form" onSubmit={saveBlockedSeats} className="space-y-3">
          <Field label="Blocked seat numbers" hint="Comma separated, e.g. 1, 2, J3. For a visual seat map use Seat Management.">
            <input className={inputCls} value={blockedText} onChange={(e) => setBlockedText(e.target.value)} placeholder="e.g. 1, 2, J3" />
          </Field>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            Blocked seats cannot be booked by customers or by manual booking. Existing confirmed bookings on these seats are not affected.
          </p>
        </form>
      </Modal>
    </div>
  );
}
