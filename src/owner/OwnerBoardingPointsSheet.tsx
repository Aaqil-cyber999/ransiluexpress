import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bus,
  Clock,
  MapPin,
  Plus,
  Route as RouteIcon,
  Trash2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useConfirm } from '../components/ConfirmModal';
import {
  MBadge,
  MEmpty,
  MError,
  MNotice,
  MRefresh,
  MSkeleton,
  Sheet,
  mBtnGhost,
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
  const confirm = useConfirm();
  const [buses, setBuses] = useState<BusRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [tripRoutes, setTripRoutes] = useState<TripRouteRow[]>([]);
  const [stops, setStops] = useState<RouteStopRow[]>([]);

  const [selectedBusId, setSelectedBusId] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState('');

  const [loading, setLoading] = useState(false);
  const [stopsLoading, setStopsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Separate quick-add inputs for Boarding & Dropping
  const [boardName, setBoardName] = useState('');
  const [boardMins, setBoardMins] = useState('0');
  const [dropName, setDropName] = useState('');
  const [dropMins, setDropMins] = useState('0');

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [busRes, routeRes, tripRes] = await Promise.all([
      supabase
        .from('buses')
        .select('id, name, registration_number, bus_type, is_active')
        .order('name'),
      supabase.from('routes').select('id, origin, destination, is_active').order('origin'),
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
    setBoardName('');
    setBoardMins('0');
    setDropName('');
    setDropMins('0');
    void loadBase();
  }, [open, loadBase]);

  // Routes associated with the selected bus (via trips)
  const { busRoutes, otherRoutes } = useMemo(() => {
    const linkedIds = new Set(
      tripRoutes.filter((tr) => tr.bus_id === selectedBusId).map((tr) => tr.route_id)
    );
    return {
      busRoutes: routes.filter((r) => linkedIds.has(r.id)),
      otherRoutes: routes.filter((r) => !linkedIds.has(r.id)),
    };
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

  // Opposite route (e.g. Gampola → Colombo ↔ Colombo → Gampola)
  const oppositeRoute = useMemo(() => {
    if (!activeRoute) return null;
    const orig = activeRoute.origin.trim().toLowerCase();
    const dest = activeRoute.destination.trim().toLowerCase();
    return (
      routes.find(
        (r) =>
          r.id !== activeRoute.id &&
          r.origin.trim().toLowerCase() === dest &&
          r.destination.trim().toLowerCase() === orig
      ) || null
    );
  }, [activeRoute, routes]);

  const boardingStops = useMemo(() => stops.filter((s) => s.is_boarding), [stops]);
  const droppingStops = useMemo(() => stops.filter((s) => s.is_dropping), [stops]);

  const addStop = async (kind: 'boarding' | 'dropping') => {
    setError(null);
    setNotice(null);
    const trimmed = (kind === 'boarding' ? boardName : dropName).trim();
    const mins = Math.max(0, Math.round(Number(kind === 'boarding' ? boardMins : dropMins) || 0));

    if (!selectedRouteId) {
      setError('Please select a route first.');
      return;
    }
    if (!trimmed) {
      setError(`Please enter a ${kind} point name.`);
      return;
    }

    const existingSame = stops.find(
      (s) => s.stop_name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    const field = kind === 'boarding' ? 'is_boarding' : 'is_dropping';

    setSaving(true);
    try {
      if (existingSame) {
        if (existingSame[field]) {
          setError(`"${trimmed}" is already in ${kind} points.`);
          return;
        }
        const { error: updErr } = await supabase
          .from('route_stops')
          .update({ [field]: true })
          .eq('id', existingSame.id);
        if (updErr) {
          setError(updErr.message);
          return;
        }
        setStops((prev) =>
          prev.map((s) => (s.id === existingSame.id ? { ...s, [field]: true } : s))
        );
      } else {
        const nextOrder =
          stops.length > 0 ? Math.max(...stops.map((s) => Number(s.stop_order || 0))) + 1 : 1;
        const { data, error: insErr } = await supabase
          .from('route_stops')
          .insert({
            route_id: selectedRouteId,
            stop_name: trimmed,
            stop_order: nextOrder,
            offset_mins: mins,
            is_boarding: kind === 'boarding',
            is_dropping: kind === 'dropping',
          })
          .select('id, route_id, stop_name, stop_order, offset_mins, is_boarding, is_dropping')
          .single();
        if (insErr) {
          setError(insErr.message);
          return;
        }
        setStops((prev) =>
          [...prev, data as RouteStopRow].sort((a, b) => a.stop_order - b.stop_order)
        );
      }

      // Mirror new boarding points to opposite route's dropping points automatically
      if (kind === 'boarding' && oppositeRoute) {
        const { data: oppStops } = await supabase
          .from('route_stops')
          .select('id, stop_name, stop_order')
          .eq('route_id', oppositeRoute.id)
          .order('stop_order', { ascending: true });
        const oppList = (oppStops || []) as Array<{
          id: string;
          stop_name: string;
          stop_order: number;
        }>;
        const matchOpp = oppList.find(
          (o) => o.stop_name.trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (matchOpp) {
          await supabase.from('route_stops').update({ is_dropping: true }).eq('id', matchOpp.id);
        } else {
          const nextOppOrder =
            oppList.length > 0 ? Math.max(...oppList.map((o) => Number(o.stop_order || 0))) + 1 : 1;
          await supabase.from('route_stops').insert({
            route_id: oppositeRoute.id,
            stop_name: trimmed,
            stop_order: nextOppOrder,
            offset_mins: mins,
            is_boarding: false,
            is_dropping: true,
          });
        }
      }

      if (kind === 'boarding') {
        setBoardName('');
        setBoardMins('0');
        setNotice(
          oppositeRoute
            ? `Added "${trimmed}" to Boarding Points (and synced to ${oppositeRoute.origin} → ${oppositeRoute.destination} Dropping Points).`
            : `Added "${trimmed}" to Boarding Points.`
        );
      } else {
        setDropName('');
        setDropMins('0');
        setNotice(`Added "${trimmed}" to Dropping Points.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const removeFromKind = async (stop: RouteStopRow, kind: 'boarding' | 'dropping') => {
    const label = kind === 'boarding' ? 'Boarding' : 'Dropping';
    const ok = await confirm({
      title: `Remove ${label} Point?`,
      message: `Remove "${stop.stop_name}" from ${label} Points?`,
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    setError(null);
    setNotice(null);

    const otherActive = kind === 'boarding' ? stop.is_dropping : stop.is_boarding;
    if (otherActive) {
      const field = kind === 'boarding' ? 'is_boarding' : 'is_dropping';
      const { error: updErr } = await supabase
        .from('route_stops')
        .update({ [field]: false })
        .eq('id', stop.id);
      if (updErr) {
        setError(updErr.message);
        return;
      }
      setStops((prev) => prev.map((s) => (s.id === stop.id ? { ...s, [field]: false } : s)));
    } else {
      const { error: delErr } = await supabase.from('route_stops').delete().eq('id', stop.id);
      if (delErr) {
        setError(delErr.message);
        return;
      }
      setStops((prev) => prev.filter((s) => s.id !== stop.id));
    }
    setNotice(`Removed "${stop.stop_name}" from ${label} Points.`);
  };

  // One-tap sync: replace current route's dropping points with opposite route's boarding points (reversed)
  const syncDroppingFromOpposite = async () => {
    if (!activeRoute || !oppositeRoute) return;
    const ok = await confirm({
      title: 'Sync Dropping Points?',
      message: `Replace ${activeRoute.origin} → ${activeRoute.destination} dropping points with ${oppositeRoute.origin} → ${oppositeRoute.destination} boarding points?`,
      confirmText: 'Yes, sync',
      cancelText: 'Cancel',
      variant: 'warning',
    });
    if (!ok) return;
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const { data: oppData, error: oppErr } = await supabase
        .from('route_stops')
        .select('stop_name, offset_mins, stop_order')
        .eq('route_id', oppositeRoute.id)
        .eq('is_boarding', true)
        .order('stop_order', { ascending: false });
      if (oppErr) {
        setError(oppErr.message);
        return;
      }

      const oppBoarding = (oppData || []) as Array<{
        stop_name: string;
        offset_mins: number;
        stop_order: number;
      }>;
      if (oppBoarding.length === 0) {
        setError(
          `No boarding points found on ${oppositeRoute.origin} → ${oppositeRoute.destination} yet.`
        );
        return;
      }

      // First clear existing dropping flag / remove dropping-only rows
      const currentBoarding = stops.filter((s) => s.is_boarding);
      const { error: clearErr } = await supabase
        .from('route_stops')
        .delete()
        .eq('route_id', activeRoute.id);
      if (clearErr) {
        setError(clearErr.message);
        return;
      }

      const combined: Array<{
        stop_name: string;
        offset_mins: number;
        is_boarding: boolean;
        is_dropping: boolean;
      }> = [];
      const seen = new Map<string, (typeof combined)[number]>();

      for (const s of currentBoarding) {
        const key = s.stop_name.trim().toLowerCase();
        if (seen.has(key)) continue;
        const row = {
          stop_name: s.stop_name.trim(),
          offset_mins: Number(s.offset_mins || 0),
          is_boarding: true,
          is_dropping: false,
        };
        seen.set(key, row);
        combined.push(row);
      }
      for (const s of oppBoarding) {
        const key = s.stop_name.trim().toLowerCase();
        if (seen.has(key)) {
          seen.get(key)!.is_dropping = true;
        } else {
          const row = {
            stop_name: s.stop_name.trim(),
            offset_mins: Number(s.offset_mins || 0),
            is_boarding: false,
            is_dropping: true,
          };
          seen.set(key, row);
          combined.push(row);
        }
      }

      const rowsToInsert = combined.map((row, idx) => ({
        route_id: activeRoute.id,
        stop_name: row.stop_name,
        stop_order: idx + 1,
        offset_mins: row.offset_mins,
        is_boarding: row.is_boarding,
        is_dropping: row.is_dropping,
      }));
      const { error: insErr } = await supabase.from('route_stops').insert(rowsToInsert);
      if (insErr) {
        setError(insErr.message);
        return;
      }

      await loadStops(activeRoute.id);
      setNotice(
        `Synced ${oppBoarding.length} dropping points from ${oppositeRoute.origin} → ${oppositeRoute.destination}.`
      );
    } finally {
      setSyncing(false);
    }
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

            {/* Step 2: Select Route */}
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
                {oppositeRoute && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#1F7A8C]">
                    <ArrowLeftRight className="h-3 w-3" />
                    Opposite route: {oppositeRoute.origin} → {oppositeRoute.destination}
                  </p>
                )}
              </div>
            )}

            {stopsLoading ? (
              <MSkeleton />
            ) : (
              <>
                {/* SECTION A: BOARDING POINTS */}
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                      <MapPin className="h-4 w-4 text-emerald-600" />
                      Boarding Points ({boardingStops.length})
                    </p>
                    <MBadge tone="green">Pickup</MBadge>
                  </div>

                  {/* Quick Add Boarding */}
                  <div className="grid grid-cols-[1fr_76px_auto] gap-1.5">
                    <input
                      className={mInput}
                      placeholder="Add boarding point…"
                      value={boardName}
                      onChange={(e) => {
                        setBoardName(e.target.value);
                        setError(null);
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      className={mInput}
                      placeholder="+min"
                      value={boardMins}
                      onChange={(e) => setBoardMins(e.target.value)}
                      title="Minutes after departure"
                    />
                    <button
                      type="button"
                      disabled={saving || !boardName.trim()}
                      onClick={() => void addStop('boarding')}
                      className="inline-flex h-11 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800 active:scale-95 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>

                  {boardingStops.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-emerald-200 bg-white/70 px-3 py-4 text-center text-xs font-medium text-emerald-700/80">
                      No boarding points yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {boardingStops.map((stop, idx) => (
                        <div
                          key={`board-${stop.id}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-white px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-700 text-[10px] font-extrabold text-white">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#022B3A]">
                                {stop.stop_name}
                              </p>
                              <p className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
                                <Clock className="h-2.5 w-2.5" />+{stop.offset_mins} min
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void removeFromKind(stop, 'boarding')}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 active:scale-95"
                            title="Remove from boarding"
                            aria-label={`Remove ${stop.stop_name} from boarding`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* SECTION B: DROPPING POINTS */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-800">
                      <MapPin className="h-4 w-4 text-rose-600" />
                      Dropping Points ({droppingStops.length})
                    </p>
                    <MBadge tone="red">Drop-off</MBadge>
                  </div>

                  {oppositeRoute && (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void syncDroppingFromOpposite()}
                      className={`${mBtnGhost} !h-9 !text-[11px] !border-rose-200 !text-rose-800 hover:!bg-rose-100/60`}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>
                        {syncing
                          ? 'Syncing…'
                          : `Sync from ${oppositeRoute.origin} → ${oppositeRoute.destination} boarding`}
                      </span>
                    </button>
                  )}

                  {/* Quick Add Dropping */}
                  <div className="grid grid-cols-[1fr_76px_auto] gap-1.5">
                    <input
                      className={mInput}
                      placeholder="Add dropping point…"
                      value={dropName}
                      onChange={(e) => {
                        setDropName(e.target.value);
                        setError(null);
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      className={mInput}
                      placeholder="+min"
                      value={dropMins}
                      onChange={(e) => setDropMins(e.target.value)}
                      title="Minutes after departure"
                    />
                    <button
                      type="button"
                      disabled={saving || !dropName.trim()}
                      onClick={() => void addStop('dropping')}
                      className="inline-flex h-11 items-center justify-center gap-1 rounded-xl bg-rose-700 px-3 text-xs font-bold text-white transition hover:bg-rose-800 active:scale-95 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>

                  {droppingStops.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-rose-200 bg-white/70 px-3 py-4 text-center text-xs font-medium text-rose-700/80">
                      No dropping points yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {droppingStops.map((stop, idx) => (
                        <div
                          key={`drop-${stop.id}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-white px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-rose-700 text-[10px] font-extrabold text-white">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#022B3A]">
                                {stop.stop_name}
                              </p>
                              <p className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
                                <Clock className="h-2.5 w-2.5" />+{stop.offset_mins} min
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void removeFromKind(stop, 'dropping')}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 active:scale-95"
                            title="Remove from dropping"
                            aria-label={`Remove ${stop.stop_name} from dropping`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
