import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bus, Power } from 'lucide-react';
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

interface OwnerBus {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  is_active: boolean;
  operating_days: string[] | null;
}

export function OwnerBuses({ profile, onBack }: { profile: UserProfile; onBack: () => void }) {
  void profile;
  const [buses, setBuses] = useState<OwnerBus[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const { data, error: dbError } = await supabase
      .from('buses')
      .select('id, name, registration_number, bus_type, total_seats, is_active, operating_days')
      .order('name');
    if (dbError) setError(dbError.message);
    else setBuses((data || []) as unknown as OwnerBus[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('owner-buses')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'buses' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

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
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 active:scale-90"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">Buses</h2>
            <p className="text-[11px] text-slate-500">Turn each bus on or off for Monday to Sunday.</p>
          </div>
        </div>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-sky-800">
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
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#FBBF24]">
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
                  <button
                    type="button"
                    onClick={() => toggleActive(bus)}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[#0B1F3A] hover:underline"
                  >
                    <Power className="h-3 w-3" /> {bus.is_active ? 'Turn bus off' : 'Turn bus on'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
