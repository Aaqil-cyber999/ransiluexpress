import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Plus,
  RefreshCw,
  Ban,
  CheckCircle,
  Users,
  Lock,
  X,
  Upload,
  LayoutGrid,
} from 'lucide-react';
import { invokeEdgeFunction, supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import { BusLoader } from '../components/BusLoader';
import { SeatMap } from '../components/SeatMap';
import {
  BUS_LAYOUT_PRESETS,
  DEFAULT_ROSA_OPTIONS,
  buildCustomBusLayout,
  buildRosa35Layout,
  buildShort25Layout,
  buildStandardBusLayout,
  inferLayoutOptions,
  type BusLayoutPresetId,
  type CustomLayoutOptions,
} from '../lib/busLayouts';
import type { AdminStats, BusLayoutConfig, RouteRecord } from '../types/booking';

interface AdminTripRow {
  id: string;
  departure_time: string;
  price_lkr: number;
  status: string;
  blocked_seats: string[];
  routes: { origin: string; destination: string };
  buses: { name: string; registration_number: string; total_seats: number };
}

interface AdminBookingRow {
  id: string;
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  total_amount_lkr: number;
  status: string;
  created_at: string;
  trips: { departure_time: string; routes: { origin: string; destination: string } };
}

interface AdminBusRow {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  amenities: string[];
  image_url: string | null;
  layout_config: BusLayoutConfig | null;
  is_active: boolean;
}

interface ManifestRow {
  seat_number: string;
  status: string;
  passenger_name: string;
  passenger_gender: string | null;
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  booking_status: string;
}

function buildLayoutFromSelection(
  preset: BusLayoutPresetId,
  custom: CustomLayoutOptions
): BusLayoutConfig {
  if (preset === 'standard_45') return buildStandardBusLayout(45);
  if (preset === 'large_49') return buildStandardBusLayout(49);
  if (preset === 'rosa_35') return buildRosa35Layout();
  if (preset === 'short_25') return buildShort25Layout();
  return buildCustomBusLayout(custom, 'custom');
}

export default function AdminPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<'trips' | 'bookings' | 'routes' | 'buses'>('trips');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [trips, setTrips] = useState<AdminTripRow[]>([]);
  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [buses, setBuses] = useState<AdminBusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Forms
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [newRouteId, setNewRouteId] = useState('');
  const [newBusId, setNewBusId] = useState('');
  const [newDepTime, setNewDepTime] = useState('');
  const [newPrice, setNewPrice] = useState('1500');

  const [showNewRoute, setShowNewRoute] = useState(false);
  const [routeOrigin, setRouteOrigin] = useState('');
  const [routeDest, setRouteDest] = useState('');
  const [routeDist, setRouteDist] = useState('120');
  const [routeMins, setRouteMins] = useState('180');

  const [showNewBus, setShowNewBus] = useState(false);
  const [busName, setBusName] = useState('');
  const [busReg, setBusReg] = useState('');
  const [busType, setBusType] = useState<'Super Luxury' | 'Luxury' | 'Semi-Luxury' | 'Express'>('Super Luxury');
  const [busPreset, setBusPreset] = useState<BusLayoutPresetId>('rosa_35');
  const [busCustomOpts, setBusCustomOpts] = useState<CustomLayoutOptions>(DEFAULT_ROSA_OPTIONS);

  // Edit Existing Bus Layout Modal
  const [editingBus, setEditingBus] = useState<AdminBusRow | null>(null);
  const [editPreset, setEditPreset] = useState<BusLayoutPresetId>('standard_45');
  const [editCustomOpts, setEditCustomOpts] = useState<CustomLayoutOptions>(DEFAULT_ROSA_OPTIONS);

  // Manifest & Seat Blocking Modals
  const [manifestTrip, setManifestTrip] = useState<AdminTripRow | null>(null);
  const [manifestRows, setManifestRows] = useState<ManifestRow[]>([]);
  const [blockingTrip, setBlockingTrip] = useState<AdminTripRow | null>(null);
  const [blockedInput, setBlockedInput] = useState('');

  const isAuthorized = profile?.role === 'admin' || profile?.role === 'staff';

  const loadData = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [statsRes, tripsRes, bookingsRes, routesRes, busesRes] = await Promise.all([
      supabase.rpc('get_admin_dashboard_stats'),
      supabase
        .from('trips')
        .select('id, departure_time, price_lkr, status, blocked_seats, routes(origin, destination), buses(name, registration_number, total_seats)')
        .order('departure_time', { ascending: false })
        .limit(30),
      supabase
        .from('bookings')
        .select('id, booking_ref, customer_name, customer_phone, total_amount_lkr, status, created_at, trips(departure_time, routes(origin, destination))')
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('routes')
        .select('id, origin, destination, distance_km, estimated_duration_mins, is_popular, is_active')
        .order('origin'),
      supabase
        .from('buses')
        .select('id, name, registration_number, bus_type, total_seats, amenities, image_url, layout_config, is_active')
        .order('name'),
    ]);

    if (statsRes.error) setError(statsRes.error.message);
    if (statsRes.data) setStats(statsRes.data as AdminStats);
    if (tripsRes.data) setTrips(tripsRes.data as unknown as AdminTripRow[]);
    if (bookingsRes.data) setBookings(bookingsRes.data as unknown as AdminBookingRow[]);
    if (routesRes.data) {
      const rList = routesRes.data as RouteRecord[];
      setRoutes(rList);
      if (rList.length > 0 && !newRouteId) setNewRouteId(rList[0].id);
    }
    if (busesRes.data) {
      const bList = busesRes.data as AdminBusRow[];
      setBuses(bList);
      if (bList.length > 0 && !newBusId) setNewBusId(bList[0].id);
    }
    setLoading(false);
  }, [isAuthorized, newRouteId, newBusId]);

  useEffect(() => {
    if (!authLoading) loadData();
  }, [authLoading, loadData]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRouteId || !newBusId || !newDepTime) return;
    const { error: err } = await supabase.from('trips').insert({
      route_id: newRouteId,
      bus_id: newBusId,
      departure_time: new Date(newDepTime).toISOString(),
      price_lkr: Number(newPrice) || 1500,
      service_fee_lkr: 75,
      hold_duration_seconds: 300,
      status: 'scheduled',
    });
    if (err) setError(err.message);
    else {
      setShowNewTrip(false);
      await loadData();
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error: err } = await supabase.from('routes').insert({
      origin: routeOrigin.trim(),
      destination: routeDest.trim(),
      distance_km: Number(routeDist) || null,
      estimated_duration_mins: Number(routeMins) || null,
      is_popular: true,
      is_active: true,
    });
    if (err) setError(err.message);
    else {
      setShowNewRoute(false);
      setRouteOrigin('');
      setRouteDest('');
      await loadData();
    }
  };

  const handleCreateBus = async (e: React.FormEvent) => {
    e.preventDefault();
    const layout = buildLayoutFromSelection(busPreset, busCustomOpts);
    const { error: err } = await supabase.from('buses').insert({
      name: busName.trim(),
      registration_number: busReg.trim().toUpperCase(),
      bus_type: busType,
      total_seats: layout.seats.length,
      layout_config: layout,
      amenities: ['AC', 'Reclining Seats', 'USB Charging'],
      is_active: true,
    });
    if (err) setError(err.message);
    else {
      setShowNewBus(false);
      setBusName('');
      setBusReg('');
      await loadData();
    }
  };

  const openEditBusLayout = (bus: AdminBusRow) => {
    const inferred = inferLayoutOptions(bus.layout_config);
    setEditingBus(bus);
    setEditPreset(inferred.preset);
    setEditCustomOpts(inferred.options);
  };

  const handleSaveBusLayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBus) return;
    const layout = buildLayoutFromSelection(editPreset, editCustomOpts);
    const { error: err } = await supabase
      .from('buses')
      .update({
        total_seats: layout.seats.length,
        layout_config: layout,
      })
      .eq('id', editingBus.id);
    if (err) setError(err.message);
    else {
      setEditingBus(null);
      await loadData();
    }
  };

  const handleTripStatus = async (tripId: string, nextStatus: string) => {
    const { error: err } = await supabase.from('trips').update({ status: nextStatus }).eq('id', tripId);
    if (err) setError(err.message);
    else await loadData();
  };

  const handleSaveBlockedSeats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTrip) return;
    const seatsArr = blockedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const { error: err } = await supabase
      .from('trips')
      .update({ blocked_seats: seatsArr })
      .eq('id', blockingTrip.id);
    if (err) setError(err.message);
    else {
      setBlockingTrip(null);
      await loadData();
    }
  };

  const openManifest = async (trip: AdminTripRow) => {
    setManifestTrip(trip);
    const { data, error: err } = await supabase.rpc('admin_get_trip_manifest', {
      p_trip_id: trip.id,
    });
    if (err) setError(err.message);
    setManifestRows((data as ManifestRow[]) || []);
  };

  const handleAdminCancelBooking = async (bookingId: string) => {
    if (!window.confirm('Cancel this customer booking?')) return;
    const res = await invokeEdgeFunction('cancel-booking', {
      bookingId,
      reason: 'Cancelled by operator admin',
    });
    if (res.error) setError(res.error);
    else await loadData();
  };

  const handleUploadBusPhoto = async (busId: string, file: File) => {
    setError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const filePath = `fleet/${busId}-${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('bus-media')
      .upload(filePath, file, { upsert: true, contentType: file.type });

    if (uploadErr) {
      setError(`Storage upload failed: ${uploadErr.message}`);
      return;
    }

    const { data: pub } = supabase.storage.from('bus-media').getPublicUrl(filePath);
    const { error: dbErr } = await supabase
      .from('buses')
      .update({ image_url: pub.publicUrl })
      .eq('id', busId);

    if (dbErr) setError(dbErr.message);
    else await loadData();
  };

  if (authLoading || loading) {
    return <BusLoader message="Loading admin panel…" fullScreen />;
  }

  if (!user || !isAuthorized) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0F172A] text-white">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#171717]">Operator & Admin Portal</h1>
        <p className="mt-1.5 text-sm text-[#737373]">
          {user
            ? 'Your account does not have admin or staff permissions.'
            : 'Sign in with an authorized Ransilu Express operator account to manage trips, buses, and bookings.'}
        </p>
        {!user && (
          <Link
            to="/auth"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Sign In to Admin Portal
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717]">Operations & Admin Panel</h1>
          <p className="text-xs text-[#737373]">Manage fleet, routes, schedules, seat blocks, and passenger manifests.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowNewTrip((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
          >
            <Plus className="h-3.5 w-3.5" />
            Schedule Trip
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Stats Grid */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p className="text-xs text-[#737373]">Confirmed Bookings</p>
            <p className="mt-1 text-2xl font-bold text-[#171717]">{stats.confirmed_bookings}</p>
            <p className="text-[11px] text-[#737373]">Total: {stats.total_bookings} · Pending: {stats.pending_bookings}</p>
          </div>
          <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p className="text-xs text-[#737373]">Active Seat Holds</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{stats.held_seats}</p>
            <p className="text-[11px] text-[#737373]">Available: {stats.available_seats}</p>
          </div>
          <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p className="text-xs text-[#737373]">Occupancy Rate</p>
            <p className="mt-1 text-2xl font-bold text-[#171717]">{stats.occupancy_rate}%</p>
            <p className="text-[11px] text-[#737373]">{stats.confirmed_seats} confirmed seats</p>
          </div>
          <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p className="text-xs text-[#737373]">Confirmed Value</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{formatLkr(stats.confirmed_booking_value_lkr)}</p>
            <p className="text-[11px] text-[#737373]">Verified online: {formatLkr(stats.verified_revenue_lkr)}</p>
          </div>
        </div>
      )}

      {/* New Trip Drawer */}
      {showNewTrip && (
        <form onSubmit={handleCreateTrip} className="rounded-2xl border border-[#E5E5E5] bg-white p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#171717]">Create Scheduled Trip</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={newRouteId}
              onChange={(e) => setNewRouteId(e.target.value)}
              className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs font-medium"
            >
              {routes.filter((r) => r.is_active).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.origin} → {r.destination}
                </option>
              ))}
            </select>
            <select
              value={newBusId}
              onChange={(e) => setNewBusId(e.target.value)}
              className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs font-medium"
            >
              {buses.filter((b) => b.is_active).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.registration_number})
                </option>
              ))}
            </select>
            <input
              type="datetime-local"
              required
              value={newDepTime}
              onChange={(e) => setNewDepTime(e.target.value)}
              className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs font-medium"
            />
            <input
              type="number"
              min={100}
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="Price (LKR)"
              className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs font-medium"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewTrip(false)} className="rounded-xl border border-[#E5E5E5] px-4 py-2 text-xs font-medium">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white">
              Create Trip
            </button>
          </div>
        </form>
      )}

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-[#E5E5E5]">
        {(['trips', 'bookings', 'routes', 'buses'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`pb-2.5 px-3 text-sm font-semibold capitalize whitespace-nowrap border-b-2 transition-colors ${
              tab === t ? 'border-[#0F172A] text-[#171717]' : 'border-transparent text-[#737373]'
            }`}
          >
            {t} (
            {t === 'trips' ? trips.length : t === 'bookings' ? bookings.length : t === 'routes' ? routes.length : buses.length}
            )
          </button>
        ))}
      </div>

      {/* TRIPS TAB */}
      {tab === 'trips' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-[#737373]">
              <tr>
                <th className="px-4 py-3 font-semibold">Route</th>
                <th className="px-4 py-3 font-semibold">Bus</th>
                <th className="px-4 py-3 font-semibold">Departure</th>
                <th className="px-4 py-3 font-semibold">Price</th>
                <th className="px-4 py-3 font-semibold">Blocked</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {trips.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-semibold text-[#171717]">
                    {t.routes?.origin} → {t.routes?.destination}
                  </td>
                  <td className="px-4 py-3 text-[#525252]">
                    {t.buses?.name} ({t.buses?.registration_number})
                  </td>
                  <td className="px-4 py-3 text-[#525252]">
                    {formatColomboDate(t.departure_time)} {formatColomboTime(t.departure_time)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#171717]">{formatLkr(t.price_lkr)}</td>
                  <td className="px-4 py-3 text-[#525252]">
                    {t.blocked_seats?.length ? t.blocked_seats.join(', ') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[#F5F5F5] px-2 py-0.5 font-semibold text-[#171717]">
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openManifest(t)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] px-2.5 py-1 text-[#171717] hover:bg-[#F5F5F5]"
                    >
                      <Users className="h-3 w-3" /> Manifest
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockingTrip(t);
                        setBlockedInput((t.blocked_seats || []).join(', '));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] px-2.5 py-1 text-[#171717] hover:bg-[#F5F5F5]"
                    >
                      <Lock className="h-3 w-3" /> Block
                    </button>
                    {t.status === 'scheduled' ? (
                      <button
                        type="button"
                        onClick={() => handleTripStatus(t.id, 'cancelled')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-red-700 hover:bg-red-50"
                      >
                        <Ban className="h-3 w-3" /> Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleTripStatus(t.id, 'scheduled')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1 text-emerald-700 hover:bg-emerald-50"
                      >
                        <CheckCircle className="h-3 w-3" /> Reopen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* BOOKINGS TAB */}
      {tab === 'bookings' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-[#737373]">
              <tr>
                <th className="px-4 py-3 font-semibold">Ref</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Route</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">{b.booking_ref}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#171717]">{b.customer_name || 'Guest'}</p>
                    <p className="text-[#737373]">{b.customer_phone}</p>
                  </td>
                  <td className="px-4 py-3 text-[#525252]">
                    {b.trips?.routes?.origin} → {b.trips?.routes?.destination}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#171717]">{formatLkr(b.total_amount_lkr)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[#F5F5F5] px-2 py-0.5 font-semibold text-[#171717]">
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(b.status === 'confirmed' || b.status === 'held') && (
                      <button
                        type="button"
                        onClick={() => handleAdminCancelBooking(b.id)}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700 hover:bg-red-50"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ROUTES TAB */}
      {tab === 'routes' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewRoute((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Route
            </button>
          </div>
          {showNewRoute && (
            <form onSubmit={handleCreateRoute} className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E5E5E5] bg-white p-4 sm:grid-cols-5">
              <input required placeholder="Origin (e.g. Colombo)" value={routeOrigin} onChange={(e) => setRouteOrigin(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
              <input required placeholder="Destination (e.g. Trincomalee)" value={routeDest} onChange={(e) => setRouteDest(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
              <input type="number" placeholder="Distance (km)" value={routeDist} onChange={(e) => setRouteDist(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
              <input type="number" placeholder="Duration (mins)" value={routeMins} onChange={(e) => setRouteMins(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
              <button type="submit" className="h-10 rounded-xl bg-[#0F172A] text-xs font-semibold text-white">Save Route</button>
            </form>
          )}
          <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-[#737373]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Origin</th>
                  <th className="px-4 py-3 font-semibold">Destination</th>
                  <th className="px-4 py-3 font-semibold">Distance</th>
                  <th className="px-4 py-3 font-semibold">Duration</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                {routes.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-semibold text-[#171717]">{r.origin}</td>
                    <td className="px-4 py-3 font-semibold text-[#171717]">{r.destination}</td>
                    <td className="px-4 py-3 text-[#525252]">{r.distance_km ? `${r.distance_km} km` : '—'}</td>
                    <td className="px-4 py-3 text-[#525252]">{r.estimated_duration_mins ? `${r.estimated_duration_mins} mins` : '—'}</td>
                    <td className="px-4 py-3">{r.is_active ? 'Active' : 'Inactive'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BUSES TAB */}
      {tab === 'buses' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewBus((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Bus
            </button>
          </div>
          {showNewBus && (() => {
            const previewLayout = buildLayoutFromSelection(busPreset, busCustomOpts);
            return (
              <form onSubmit={handleCreateBus} className="space-y-4 rounded-2xl border border-[#E5E5E5] bg-white p-4 sm:p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input required placeholder="Bus Name (e.g. Ransilu Rosa Express)" value={busName} onChange={(e) => setBusName(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
                  <input required placeholder="Reg No (e.g. NC-1234)" value={busReg} onChange={(e) => setBusReg(e.target.value)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs" />
                  <select value={busType} onChange={(e) => setBusType(e.target.value as typeof busType)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs">
                    <option value="Super Luxury">Super Luxury</option>
                    <option value="Luxury">Luxury</option>
                    <option value="Semi-Luxury">Semi-Luxury</option>
                    <option value="Express">Express</option>
                  </select>
                  <select value={busPreset} onChange={(e) => setBusPreset(e.target.value as BusLayoutPresetId)} className="h-10 rounded-xl border border-[#E5E5E5] px-3 text-xs font-semibold">
                    {BUS_LAYOUT_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr]">
                  <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-[#0F172A]">Seat Layout Configuration</p>
                      <span className="rounded-full bg-[#0F172A] px-2.5 py-0.5 text-[11px] font-bold text-[#FDE68A]">
                        Total: {previewLayout.seats.length} seats
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B]">
                      {BUS_LAYOUT_PRESETS.find((p) => p.id === busPreset)?.description}
                    </p>

                    {busPreset === 'custom' && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-3">
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Left / row</span>
                          <select
                            value={busCustomOpts.leftSeatsPerRow}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, leftSeatsPerRow: Number(e.target.value) as 1 | 2 }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          >
                            <option value={1}>1 seat (Single)</option>
                            <option value={2}>2 seats (Double)</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Left rows</span>
                          <input
                            type="number"
                            min={1}
                            max={15}
                            value={busCustomOpts.leftRows}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, leftRows: Number(e.target.value) }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Right / row</span>
                          <select
                            value={busCustomOpts.rightSeatsPerRow}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, rightSeatsPerRow: Number(e.target.value) as 1 | 2 }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          >
                            <option value={1}>1 seat (Single)</option>
                            <option value={2}>2 seats (Double)</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Right rows</span>
                          <input
                            type="number"
                            min={1}
                            max={15}
                            value={busCustomOpts.rightRows}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, rightRows: Number(e.target.value) }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Jump seats</span>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={busCustomOpts.jumpingSeats}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, jumpingSeats: Number(e.target.value) }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Rear row</span>
                          <input
                            type="number"
                            min={0}
                            max={6}
                            value={busCustomOpts.rearSeats}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, rearSeats: Number(e.target.value) }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          />
                        </label>
                        <label className="space-y-1 col-span-2 sm:col-span-3">
                          <span className="text-[10px] font-semibold uppercase text-[#64748B]">Driver side</span>
                          <select
                            value={busCustomOpts.driverSide}
                            onChange={(e) => setBusCustomOpts((o) => ({ ...o, driverSide: e.target.value as 'right' | 'left' }))}
                            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                          >
                            <option value="right">Right Side (Sri Lanka / RHD)</option>
                            <option value="left">Left Side (LHD)</option>
                          </select>
                        </label>
                      </div>
                    )}

                    <div className="pt-2 flex justify-end gap-2">
                      <button type="button" onClick={() => setShowNewBus(false)} className="h-9 rounded-xl border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#334155]">
                        Cancel
                      </button>
                      <button type="submit" className="h-9 rounded-xl bg-[#0F172A] px-5 text-xs font-semibold text-white">
                        Save Bus ({previewLayout.seats.length} seats)
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#EEF4FA] p-3">
                    <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
                      Live Seat Map Preview
                    </p>
                    <SeatMap layout={previewLayout} seatMap={[]} selectedSeats={[]} onToggleSeat={() => {}} disabled />
                  </div>
                </div>
              </form>
            );
          })()}
          <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-[#737373]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Photo</th>
                  <th className="px-4 py-3 font-semibold">Bus Name</th>
                  <th className="px-4 py-3 font-semibold">Reg Number</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Capacity</th>
                  <th className="px-4 py-3 font-semibold">Amenities</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                {buses.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3">
                      <img
                        src={b.image_url || `${import.meta.env.BASE_URL}images/hero-bus.jpg`}
                        alt={b.name}
                        className="h-10 w-14 rounded-lg object-cover border border-[#E2E8F0]"
                      />
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#171717]">{b.name}</td>
                    <td className="px-4 py-3 font-mono text-[#525252]">{b.registration_number}</td>
                    <td className="px-4 py-3 text-[#525252]">{b.bus_type}</td>
                    <td className="px-4 py-3 text-[#525252]">
                      <span className="font-semibold text-[#0F172A]">{b.total_seats} seats</span>
                      {b.layout_config?.preset === 'rosa_35' && (
                        <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          Rosa
                        </span>
                      )}
                      {b.layout_config?.preset === 'short_25' && (
                        <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                          Short 25
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#737373]">{b.amenities?.join(', ')}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditBusLayout(b)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                      >
                        <LayoutGrid className="h-3 w-3" />
                        <span>Layout</span>
                      </button>
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]">
                        <Upload className="h-3 w-3" />
                        <span>Photo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadBusPhoto(b.id, f);
                          }}
                        />
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Passenger Manifest Modal */}
      {manifestTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#171717]">
                  Passenger Manifest — {manifestTrip.routes?.origin} → {manifestTrip.routes?.destination}
                </h3>
                <p className="text-xs text-[#737373]">
                  {formatColomboDate(manifestTrip.departure_time)} {formatColomboTime(manifestTrip.departure_time)}
                </p>
              </div>
              <button type="button" onClick={() => setManifestTrip(null)} className="rounded-lg p-1.5 hover:bg-[#F5F5F5]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 max-h-80 overflow-y-auto">
              {manifestRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#737373]">No active or confirmed seats on this trip yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E5E5] text-[#737373]">
                    <tr>
                      <th className="py-2">Seat</th>
                      <th className="py-2">Passenger</th>
                      <th className="py-2">Gender</th>
                      <th className="py-2">Contact</th>
                      <th className="py-2">Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {manifestRows.map((m) => (
                      <tr key={m.seat_number}>
                        <td className="py-2 font-bold">#{m.seat_number}</td>
                        <td className="py-2">{m.passenger_name || m.customer_name}</td>
                        <td className="py-2 capitalize">{m.passenger_gender || '—'}</td>
                        <td className="py-2">{m.customer_phone}</td>
                        <td className="py-2 font-mono">{m.booking_ref}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Block Seats Modal */}
      {blockingTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSaveBlockedSeats} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#171717]">Block Operator Seats</h3>
              <button type="button" onClick={() => setBlockingTrip(null)} className="rounded-lg p-1.5 hover:bg-[#F5F5F5]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#737373]">
              Enter comma-separated seat numbers to block for crew or maintenance (e.g. <code className="font-mono">1, 2</code>).
            </p>
            <input
              type="text"
              value={blockedInput}
              onChange={(e) => setBlockedInput(e.target.value)}
              placeholder="e.g. 1, 2"
              className="h-10 w-full rounded-xl border border-[#E5E5E5] px-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBlockingTrip(null)} className="rounded-xl border border-[#E5E5E5] px-4 py-2 text-xs font-medium">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white">
                Save Blocked Seats
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Bus Seat Layout Modal */}
      {editingBus && (() => {
        const editPreview = buildLayoutFromSelection(editPreset, editCustomOpts);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
            <form onSubmit={handleSaveBusLayout} className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#171717]">
                    Configure Seat Layout — {editingBus.name}
                  </h3>
                  <p className="text-xs text-[#737373]">
                    {editingBus.registration_number} · Current capacity: {editingBus.total_seats} seats
                  </p>
                </div>
                <button type="button" onClick={() => setEditingBus(null)} className="rounded-lg p-1.5 hover:bg-[#F5F5F5]">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr]">
                <div className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Bus Layout Preset</span>
                    <select
                      value={editPreset}
                      onChange={(e) => setEditPreset(e.target.value as BusLayoutPresetId)}
                      className="h-10 w-full rounded-xl border border-[#E5E5E5] px-3 text-xs font-semibold"
                    >
                      {BUS_LAYOUT_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </label>
                  <p className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-2.5 text-[11px] text-[#475569]">
                    {BUS_LAYOUT_PRESETS.find((p) => p.id === editPreset)?.description}
                  </p>

                  {editPreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Left / row</span>
                        <select
                          value={editCustomOpts.leftSeatsPerRow}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, leftSeatsPerRow: Number(e.target.value) as 1 | 2 }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        >
                          <option value={1}>1 seat (Single)</option>
                          <option value={2}>2 seats (Double)</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Left rows</span>
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={editCustomOpts.leftRows}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, leftRows: Number(e.target.value) }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Right / row</span>
                        <select
                          value={editCustomOpts.rightSeatsPerRow}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, rightSeatsPerRow: Number(e.target.value) as 1 | 2 }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        >
                          <option value={1}>1 seat (Single)</option>
                          <option value={2}>2 seats (Double)</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Right rows</span>
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={editCustomOpts.rightRows}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, rightRows: Number(e.target.value) }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Jump seats</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={editCustomOpts.jumpingSeats}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, jumpingSeats: Number(e.target.value) }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Rear row</span>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={editCustomOpts.rearSeats}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, rearSeats: Number(e.target.value) }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        />
                      </label>
                      <label className="space-y-1 col-span-2">
                        <span className="text-[10px] font-semibold uppercase text-[#64748B]">Driver side</span>
                        <select
                          value={editCustomOpts.driverSide}
                          onChange={(e) => setEditCustomOpts((o) => ({ ...o, driverSide: e.target.value as 'right' | 'left' }))}
                          className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs"
                        >
                          <option value="right">Right Side (Sri Lanka / RHD)</option>
                          <option value="left">Left Side (LHD)</option>
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="rounded-xl bg-[#0F172A] px-3.5 py-2.5 flex items-center justify-between text-white">
                    <span className="text-[11px] font-semibold text-slate-300">New Total Capacity</span>
                    <span className="font-display text-lg font-extrabold text-[#FDE68A]">{editPreview.seats.length} seats</span>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setEditingBus(null)} className="rounded-xl border border-[#E5E5E5] px-4 py-2 text-xs font-medium">
                      Cancel
                    </button>
                    <button type="submit" className="rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white">
                      Save Layout
                    </button>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#EEF4FA] p-3">
                  <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
                    Live Seat Map Preview
                  </p>
                  <SeatMap layout={editPreview} seatMap={[]} selectedSeats={[]} onToggleSeat={() => {}} disabled />
                </div>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
