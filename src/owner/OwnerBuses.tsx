import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Bus, ChevronDown, ChevronUp, Pencil, Power, SlidersHorizontal } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { UserProfile } from '../types/booking';
import {
  WEEKDAYS,
  colomboDayKey,
  daySummary,
  normalizeDays,
  toggleDay,
  type DayKey,
} from '../lib/operatingDays';
import { MBadge, MEmpty, MError, MNotice, MRefresh, MSkeleton, mCard } from './OwnerUi';
import { OwnerBusEditSheet } from './OwnerBusEditSheet';

interface OwnerBus {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  is_active: boolean;
  operating_days: string[] | null;
}

interface OwnerRouteRow {
  id: string;
  origin: string;
  destination: string;
  is_active: boolean;
}

export function OwnerBuses({ profile, onBack }: { profile: UserProfile; onBack: () => void }) {
  void profile;
  const [buses, setBuses] = useState<OwnerBus[]>([]);
  const [routes, setRoutes] = useState<OwnerRouteRow[]>([]);
  const [editingBus, setEditingBus] = useState<OwnerBus | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const [busesRes, routesRes] = await Promise.all([
      supabase
        .from('buses')
        .select('id, name, registration_number, bus_type, total_seats, is_active, operating_days')
        .order('name'),
      supabase
        .from('routes')
        .select('id, origin, destination, is_active')
        .order('origin'),
    ]);
    if (busesRes.error) setError(busesRes.error.message);
    else setBuses((busesRes.data || []) as unknown as OwnerBus[]);
    if (routesRes.error) setError(routesRes.error.message);
    else setRoutes((routesRes.data || []) as unknown as OwnerRouteRow[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('owner-buses-routes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'buses' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const toggleRouteActive = async (route: OwnerRouteRow) => {
    setError(null);
    setNotice(null);
    const next = !route.is_active;
    setRoutes((prev) => prev.map((r) => (r.id === route.id ? { ...r, is_active: next } : r)));
    const { error: dbError } = await supabase
      .from('routes')
      .update({ is_active: next })
      .eq('id', route.id);
    if (dbError) {
      setError(dbError.message);
      await load(true);
      return;
    }
    setNotice(
      `${route.origin} → ${route.destination} is now ${next ? 'OPEN for bookings' : 'CLOSED (hidden from customers)'}.`
    );
  };

  const setPairDirection = async (
    going: OwnerRouteRow | undefined,
    coming: OwnerRouteRow | undefined,
    goingOpen: boolean,
    comingOpen: boolean
  ) => {
    setError(null);
    setNotice(null);
    const updates: Array<{ id: string; is_active: boolean }> = [];
    if (going) updates.push({ id: going.id, is_active: goingOpen });
    if (coming) updates.push({ id: coming.id, is_active: comingOpen });
    if (updates.length === 0) return;

    setRoutes((prev) =>
      prev.map((r) => {
        const hit = updates.find((u) => u.id === r.id);
        return hit ? { ...r, is_active: hit.is_active } : r;
      })
    );

    const results = await Promise.all(
      updates.map((u) => supabase.from('routes').update({ is_active: u.is_active }).eq('id', u.id))
    );
    const failed = results.find((res) => res.error);
    if (failed?.error) {
      setError(failed.error.message);
      await load(true);
      return;
    }
    if (going && coming) {
      const label =
        goingOpen && comingOpen
          ? 'Both directions OPEN'
          : goingOpen
          ? `Only ${going.origin} → ${going.destination} OPEN`
          : comingOpen
          ? `Only ${coming.origin} → ${coming.destination} OPEN`
          : 'Both directions CLOSED';
      setNotice(`${going.origin} ↔ ${going.destination}: ${label}.`);
    }
  };

  const routePairs = useMemo(() => {
    const used = new Set<string>();
    const pairs: Array<{ key: string; label: string; going: OwnerRouteRow; coming?: OwnerRouteRow }> = [];
    for (const r of routes) {
      if (used.has(r.id)) continue;
      const reverse = routes.find(
        (other) =>
          other.id !== r.id &&
          !used.has(other.id) &&
          other.origin.toLowerCase() === r.destination.toLowerCase() &&
          other.destination.toLowerCase() === r.origin.toLowerCase()
      );
      used.add(r.id);
      if (reverse) used.add(reverse.id);
      pairs.push({
        key: `${r.origin}-${r.destination}`,
        label: reverse ? `${r.origin} ↔ ${r.destination}` : `${r.origin} → ${r.destination}`,
        going: r,
        coming: reverse,
      });
    }
    return pairs;
  }, [routes]);

  const saveDays = async (bus: OwnerBus, days: DayKey[]) => {
    setError(null);
    setNotice(null);
    setBuses((prev) => prev.map((b) => (b.id === bus.id ? { ...b, operating_days: days } : b)));
    const { error: dbError } = await supabase.from('buses').update({ operating_days: days }).eq('id', bus.id);
    if (dbError) {
      setError(dbError.message);
      await load(true);
      return;
    }
    setNotice(`${bus.name}: ${daySummary(days)}.`);
  };

  const toggleBusDay = (bus: OwnerBus, key: DayKey) => {
    void saveDays(bus, toggleDay(normalizeDays(bus.operating_days), key));
  };

  const toggleActive = async (bus: OwnerBus) => {
    setError(null);
    setNotice(null);
    const next = !bus.is_active;
    setBuses((prev) => prev.map((b) => (b.id === bus.id ? { ...b, is_active: next } : b)));
    const { error: dbError } = await supabase.from('buses').update({ is_active: next }).eq('id', bus.id);
    if (dbError) {
      setError(dbError.message);
      await load(true);
      return;
    }
    setNotice(`${bus.name} is now ${next ? 'active' : 'inactive'}.`);
  };

  const todayKey = colomboDayKey();
  const todayName = WEEKDAYS.find((d) => d.key === todayKey)?.long || '';
  const onToday = useMemo(
    () => buses.filter((b) => b.is_active && normalizeDays(b.operating_days).includes(todayKey)).length,
    [buses, todayKey]
  );

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to More"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#BFDBF7] bg-white text-[#022B3A] transition hover:bg-[#E1E5F2]/60 active:scale-90"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-[#022B3A]">Buses &amp; Route Control</h2>
            <p className="text-[11px] text-[#1F7A8C]">Turn each bus or specific direction on/off.</p>
          </div>
        </div>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <div className="rounded-xl border border-[#BFDBF7] bg-[#BFDBF7]/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#022B3A]">
        Today is {todayName} · {onToday} of {buses.length} bus{buses.length === 1 ? '' : 'es'} running. On an off day the bus&apos;s trips are hidden from customers and new bookings are blocked.
      </div>

      <MError message={error} />
      <MNotice message={notice} />

      {loading ? (
        <MSkeleton />
      ) : buses.length === 0 ? (
        <MEmpty icon={<Bus className="h-8 w-8" />} title="No buses in fleet" text="Buses added by the administrator will appear here." />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {buses.map((bus) => {
            const days = normalizeDays(bus.operating_days);
            const onTodayBus = days.includes(todayKey);
            return (
              <div key={bus.id} className={`${mCard} ${bus.is_active ? '' : 'opacity-75'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#022B3A] to-[#1F7A8C] text-[#BFDBF7]">
                      <Bus className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-slate-900">{bus.name}</p>
                      <p className="truncate text-[11px] font-semibold text-slate-500">
                        {bus.registration_number} · {bus.bus_type} · {bus.total_seats} seats
                      </p>
                    </div>
                  </div>
                  <MBadge tone={bus.is_active ? 'green' : 'slate'}>{bus.is_active ? 'Active' : 'Inactive'}</MBadge>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">On / off · Mon to Sun</p>
                  <MBadge tone={bus.is_active && onTodayBus ? 'green' : 'red'}>
                    {!bus.is_active ? 'Bus off' : onTodayBus ? `On today (${WEEKDAYS.find((d) => d.key === todayKey)?.short})` : 'Off today'}
                  </MBadge>
                </div>

                <div className="mt-2 grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((d) => {
                    const on = days.includes(d.key);
                    const isToday = d.key === todayKey;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleBusDay(bus, d.key)}
                        aria-pressed={on}
                        aria-label={`${d.long}: ${on ? 'on' : 'off'}`}
                        title={`${d.long}: ${on ? 'on' : 'off'}`}
                        className={`flex flex-col items-center rounded-xl border py-1.5 text-[11px] font-bold transition active:scale-95 ${
                          on
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-50 text-slate-400'
                        } ${isToday ? 'ring-2 ring-[#0B1F3A]/25' : ''}`}
                      >
                        <span>{d.short}</span>
                        <span className="text-[9px] font-semibold uppercase tracking-wide">{on ? 'On' : 'Off'}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                  <span className="truncate">Runs: {daySummary(days)}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setEditingBus(bus)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F7A8C] hover:underline"
                    >
                      <Pencil className="h-3 w-3" /> Edit Details &amp; Times
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(bus)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1F3A] hover:underline"
                    >
                      <Power className="h-3 w-3" /> {bus.is_active ? 'Turn bus off' : 'Turn bus on'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Advanced: Close/Open Specific Route Directions (Going vs Coming) */}
      <section className={`${mCard} space-y-3`}>
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#BFDBF7]/60 text-[#022B3A]">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-extrabold text-[#022B3A]">Advanced · Route Direction On / Off</p>
              <p className="text-[11px] text-[#1F7A8C]">
                Close only one direction (e.g. only going, no coming back) without turning off the whole bus.
              </p>
            </div>
          </div>
          {advancedOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#1F7A8C]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#1F7A8C]" />
          )}
        </button>

        {advancedOpen && (
          <div className="grid gap-3 pt-1 md:grid-cols-2">
            {routePairs.length === 0 ? (
              <p className="text-xs text-[#1F7A8C]">No routes found.</p>
            ) : (
              routePairs.map((pair) => {
                const gOpen = pair.going.is_active;
                const cOpen = pair.coming ? pair.coming.is_active : false;
                return (
                  <div
                    key={pair.key}
                    className="space-y-2.5 rounded-2xl border border-[#BFDBF7] bg-[#E1E5F2]/35 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#022B3A]">{pair.label}</p>
                      <MBadge tone={gOpen && (!pair.coming || cOpen) ? 'green' : !gOpen && !cOpen ? 'red' : 'amber'}>
                        {!pair.coming
                          ? gOpen ? 'Open' : 'Closed'
                          : gOpen && cOpen
                          ? 'Both Open'
                          : gOpen
                          ? 'Going Only'
                          : cOpen
                          ? 'Coming Only'
                          : 'Both Closed'}
                      </MBadge>
                    </div>

                    {/* Individual direction toggles */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => void toggleRouteActive(pair.going)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-[0.98] ${
                          gOpen
                            ? 'border-[#1F7A8C] bg-white text-[#022B3A] shadow-2xs'
                            : 'border-red-200 bg-red-50/80 text-red-700'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1 truncate">
                          <span className="truncate">{pair.going.origin}</span>
                          <ArrowRight className="h-3 w-3 shrink-0" />
                          <span className="truncate">{pair.going.destination}</span>
                        </span>
                        <span
                          className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            gOpen ? 'bg-[#1F7A8C] text-white' : 'bg-red-600 text-white'
                          }`}
                        >
                          {gOpen ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      {pair.coming && (
                        <button
                          type="button"
                          onClick={() => void toggleRouteActive(pair.coming!)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-[0.98] ${
                            cOpen
                              ? 'border-[#1F7A8C] bg-white text-[#022B3A] shadow-2xs'
                              : 'border-red-200 bg-red-50/80 text-red-700'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1 truncate">
                            <span className="truncate">{pair.coming.origin}</span>
                            <ArrowRight className="h-3 w-3 shrink-0" />
                            <span className="truncate">{pair.coming.destination}</span>
                          </span>
                          <span
                            className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              cOpen ? 'bg-[#1F7A8C] text-white' : 'bg-red-600 text-white'
                            }`}
                          >
                            {cOpen ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Quick presets */}
                    {pair.coming && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void setPairDirection(pair.going, pair.coming, true, true)}
                          className="rounded-lg border border-[#BFDBF7] bg-white px-2.5 py-1 text-[10px] font-bold text-[#022B3A] hover:bg-[#BFDBF7]/40"
                        >
                          Both Open
                        </button>
                        <button
                          type="button"
                          onClick={() => void setPairDirection(pair.going, pair.coming, true, false)}
                          className="rounded-lg border border-[#BFDBF7] bg-white px-2.5 py-1 text-[10px] font-bold text-[#1F7A8C] hover:bg-[#BFDBF7]/40"
                        >
                          Only Going
                        </button>
                        <button
                          type="button"
                          onClick={() => void setPairDirection(pair.going, pair.coming, false, true)}
                          className="rounded-lg border border-[#BFDBF7] bg-white px-2.5 py-1 text-[10px] font-bold text-[#1F7A8C] hover:bg-[#BFDBF7]/40"
                        >
                          Only Coming
                        </button>
                        <button
                          type="button"
                          onClick={() => void setPairDirection(pair.going, pair.coming, false, false)}
                          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-bold text-red-700 hover:bg-red-100"
                        >
                          Both Closed
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      <OwnerBusEditSheet
        bus={editingBus}
        onClose={() => setEditingBus(null)}
        onSaved={() => load(true)}
      />
    </div>
  );
}
