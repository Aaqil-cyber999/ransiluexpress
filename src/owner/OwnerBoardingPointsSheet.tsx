import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bus, Clock, MapPin, Plus, Route as RouteIcon, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  MBadge,
  MEmpty,
  MError,
  MNotice,
  MRefresh,
  MSkeleton,
  Sheet,
  mBtn,
  mCard,
  mInput,
  mLabel,
  mSelect,
} from './OwnerUi';

interface BusRow {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  is_active: boolean;
}

interface RouteRow {
  id: string;
  origin: string;
  destination: string;
  is_active: boolean;
}

interface TripRouteRow {
  bus_id: string;
  route_id: string;
}

interface RouteStopRow {
  id: string;
  route_id: string;
  stop_name: string;
  stop_order: number;
  offset_mins: number;
  is_boarding: boolean;
  is_dropping: boolean;
}

export function OwnerBoardingPointsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [buses, setBuses] = useState<BusRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [tripRoutes, setTripRoutes] = useState<TripRouteRow[]>([]);
  const [stops, setStops] = useState<RouteStopRow[]>([]);

  const [selectedBusId, setSelectedBusId] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState('');

  const [loading, setLoading] = useState(false);
  const [stopsLoading, setStopsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add-stop form
  const [stopName, setStopName] = useState('');
  const [offsetMins, setOffsetMins] = useState('0');
  const [isBoarding, setIsBoarding] = useState(true);
  const [isDropping, setIsDropping] = useState(true);

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [busRes, routeRes, tripRes] = await Promise.all([
      supabase
        .from('buses')
        .select('id, name, registration_number, bus_type, is_active')
        .order('name'),
      supabase
        .from('routes')
        .select('id, origin, destination, is_active')
        .order('origin'),
      supabase.from('trips').select('bus_id, route_id').limit(500),
    ]);
    setLoading(false);

    if (busRes.error) {
      setError(busRes.error.message);
      return;
    }
    if (routeRes.error) {
      setError(routeRes.error.message);
      return;
    }

    const busList = (busRes.data || []) as BusRow[];
    const routeList = (routeRes.data || []) as RouteRow[];
    const tripList = (tripRes.data || []) as TripRouteRow[];

    setBuses(busList);
    setRoutes(routeList);
    setTripRoutes(tripList);
    setSelectedBusId((prev) =>
      prev && busList.some((b) => b.id === prev) ? prev : busList[0]?.id || ''
    );
  }, []);

  const loadStops = useCallback(async (routeId: string) => {
    if (!routeId) {
      setStops([]);
      return;
    }
    setStopsLoading(true);
    setError(null);
    const { data, error: dbErr } = await supabase
      .from('route_stops')
      .select('id, route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping')
      .eq('route_id', routeId)
      .order('stop_order', { ascending: true });
    setStopsLoading(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    setStops((data || []) as RouteStopRow[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setError(null);
    setStopName('');
    setOffsetMins('0');
    setIsBoarding(true);
    setIsDropping(true);
    void loadBase();
  }, [open, loadBase]);

  // Routes associated with the selected bus (via scheduled/past trips)
  const { busRoutes, otherRoutes } = useMemo(() => {
    const linkedIds = new Set(
      tripRoutes.filter((tr) => tr.bus_id === selectedBusId).map((tr) => tr.route_id)
    );
    const linked = routes.filter((r) => linkedIds.has(r.id));
    const others = routes.filter((r) => !linkedIds.has(r.id));
    return { busRoutes: linked, otherRoutes: others };
  }, [routes, tripRoutes, selectedBusId]);

  useEffect(() => {
    if (!selectedBusId) {
      setSelectedRouteId('');
      return;
    }
    const candidates = busRoutes.length > 0 ? busRoutes : otherRoutes;
    setSelectedRouteId((prev) =>
      prev && candidates.some((r) => r.id === prev) ? prev : candidates[0]?.id || ''
    );
  }, [selectedBusId, busRoutes, otherRoutes]);

  useEffect(() => {
    if (!open || !selectedRouteId) return;
    void loadStops(selectedRouteId);
  }, [open, selectedRouteId, loadStops]);

  const activeBus = useMemo(
    () => buses.find((b) => b.id === selectedBusId) || null,
    [buses, selectedBusId]
  );
  const activeRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || null,
    [routes, selectedRouteId]
  );

  const handleAddStop = async () => {
    setError(null);
    setNotice(null);
    const trimmed = stopName.trim();
    if (!selectedRouteId) {
      setError('Please select a route first.');
      return;
    }
    if (!trimmed) {
      setError('Please enter a boarding / dropping point name.');
      return;
    }
    if (!isBoarding && !isDropping) {
      setError('Select at least one: Boarding or Dropping.');
      return;
    }
    const mins = Math.max(0, Math.round(Number(offsetMins) || 0));
    const nextOrder =
      stops.length > 0 ? Math.max(...stops.map((s) => Number(s.stop_order || 0))) + 1 : 0;

    setSaving(true);
    const { data, error: dbErr } = await supabase
      .from('route_stops')
      .insert({
        route_id: selectedRouteId,
        stop_name: trimmed,
        stop_order: nextOrder,
        offset_mins: mins,
        is_boarding: isBoarding,
        is_dropping: isDropping,
      })
      .select('id, route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping')
      .single();
    setSaving(false);

    if (dbErr) {
      setError(dbErr.message);
      return;
    }

    setStops((prev) => [...prev, data as RouteStopRow].sort((a, b) => a.stop_order - b.stop_order));
    setStopName('');
    setOffsetMins('0');
    setNotice(`Added "${trimmed}" successfully.`);
  };

  const toggleFlag = async (stop: RouteStopRow, field: 'is_boarding' | 'is_dropping') => {
    const nextVal = !stop[field];
    const otherVal = field === 'is_boarding' ? stop.is_dropping : stop.is_boarding;
    if (!nextVal && !otherVal) {
      setError('Each stop must be at least a Boarding or Dropping point.');
      return;
    }
    setError(null);
    setNotice(null);
    const { error: dbErr } = await supabase
      .from('route_stops')
      .update({ [field]: nextVal })
      .eq('id', stop.id);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    setStops((prev) => prev.map((s) => (s.id === stop.id ? { ...s, [field]: nextVal } : s)));
  };

  const handleDelete = async (stop: RouteStopRow) => {
    if (!window.confirm(`Remove "${stop.stop_name}" from this route?`)) return;
    setError(null);
    setNotice(null);
    const { error: dbErr } = await supabase.from('route_stops').delete().eq('id', stop.id);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    setStops((prev) => prev.filter((s) => s.id !== stop.id));
    setNotice(`Removed "${stop.stop_name}".`);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Boarding & Dropping Points"
      subtitle={
        activeBus
          ? `${activeBus.name} · ${activeBus.registration_number}`
          : 'Select a bus to manage stops'
      }
    >
      <div className="space-y-4">
        <MError message={error} />
        <MNotice message={notice} />

        {loading ? (
          <MSkeleton />
        ) : buses.length === 0 ? (
          <MEmpty
            icon={<Bus className="h-7 w-7" />}
            title="No buses found"
            text="Add a bus first before configuring boarding and dropping points."
          />
        ) : (
          <>
            {/* Step 1: Select Bus */}
            <div className={mCard}>
              <label className={mLabel}>1. Select Bus</label>
              <div className="grid grid-cols-1 gap-2">
                {buses.map((b) => {
                  const selected = b.id === selectedBusId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedBusId(b.id);
                        setNotice(null);
                        setError(null);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                        selected
                          ? 'border-[#1F7A8C] bg-[#E1E5F2]/80 ring-2 ring-[#1F7A8C]/20'
                          : 'border-slate-200 bg-white hover:border-[#BFDBF7]'
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          selected ? 'bg-[#022B3A] text-white' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Bus className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-extrabold text-[#022B3A]">
                          {b.name}
                        </span>
                        <span className="block truncate text-[11px] font-medium text-slate-500">
                          {b.registration_number} · {b.bus_type}
                        </span>
                      </span>
                      <MBadge tone={b.is_active ? 'green' : 'slate'}>
                        {b.is_active ? 'Active' : 'Off'}
                      </MBadge>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Select Route for that Bus */}
            {routes.length > 0 && (
              <div>
                <label className={mLabel}>
                  <span className="inline-flex items-center gap-1">
                    <RouteIcon className="h-3.5 w-3.5 text-[#1F7A8C]" /> 2. Route
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <select
                    className={mSelect}
                    value={selectedRouteId}
                    onChange={(e) => {
                      setSelectedRouteId(e.target.value);
                      setNotice(null);
                      setError(null);
                    }}
                  >
                    {busRoutes.length > 0 && (
                      <optgroup label="Routes for this bus">
                        {busRoutes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.origin} → {r.destination}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherRoutes.length > 0 && (
                      <optgroup label={busRoutes.length > 0 ? 'Other routes' : 'All routes'}>
                        {otherRoutes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.origin} → {r.destination}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <MRefresh onClick={() => loadStops(selectedRouteId)} busy={stopsLoading} />
                </div>
                {activeRoute && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    Stops saved here appear on passenger checkout, seat selection, and tickets for{' '}
                    <strong>
                      {activeRoute.origin} → {activeRoute.destination}
                    </strong>
                    .
                  </p>
                )}
              </div>
            )}

            {/* Add New Boarding / Dropping Point */}
            {selectedRouteId && (
              <div className={`${mCard} space-y-3`}>
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#022B3A]">
                  <Plus className="h-4 w-4 text-[#1F7A8C]" /> Add New Point
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_110px]">
                  <div>
                    <label className={mLabel}>Stop / Point Name</label>
                    <input
                      className={mInput}
                      placeholder="e.g. Peradeniya Junction"
                      value={stopName}
                      onChange={(e) => {
                        setStopName(e.target.value);
                        setError(null);
                      }}
                    />
                  </div>
                  <div>
                    <label className={mLabel}>+ Minutes</label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      className={mInput}
                      value={offsetMins}
                      onChange={(e) => setOffsetMins(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsBoarding((v) => !v)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      isBoarding
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {isBoarding ? '✓ ' : ''}Boarding Point
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDropping((v) => !v)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      isDropping
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {isDropping ? '✓ ' : ''}Dropping Point
                  </button>
                </div>
                <button
                  type="button"
                  disabled={saving || !stopName.trim()}
                  onClick={handleAddStop}
                  className={mBtn}
                >
                  <MapPin className="h-4 w-4" />
                  <span>{saving ? 'Adding…' : 'Add Point'}</span>
                </button>
              </div>
            )}

            {/* Existing Stops List */}
            <div>
              <p className={mLabel}>Existing Points ({stops.length})</p>
              {stopsLoading ? (
                <MSkeleton />
              ) : stops.length === 0 ? (
                <MEmpty
                  icon={<MapPin className="h-7 w-7" />}
                  title="No stops yet"
                  text="Add boarding and dropping points above for this route."
                />
              ) : (
                <div className="space-y-2">
                  {stops.map((stop, idx) => (
                    <div
                      key={stop.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#022B3A] text-[11px] font-extrabold text-white">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#022B3A]">
                              {stop.stop_name}
                            </p>
                            <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                              <Clock className="h-3 w-3" />+{stop.offset_mins} min from departure
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDelete(stop)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 active:scale-95"
                          title="Delete stop"
                          aria-label={`Delete ${stop.stop_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleFlag(stop, 'is_boarding')}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                            stop.is_boarding
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          {stop.is_boarding ? '✓ ' : ''}Boarding
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFlag(stop, 'is_dropping')}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                            stop.is_dropping
                              ? 'border-rose-300 bg-rose-50 text-rose-700'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          {stop.is_dropping ? '✓ ' : ''}Dropping
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
