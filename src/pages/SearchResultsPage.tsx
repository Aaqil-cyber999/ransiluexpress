import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { loadCache, saveCache } from '../lib/cache';
import { formatYmdColomboDate, getColomboTodayIso } from '../lib/format';
import {
  buildDestinationOptions,
  buildOriginOptions,
  type SearchStopRow,
} from '../lib/stopSearch';
import { BusCard } from '../components/BusCard';
import { BusLoader } from '../components/BusLoader';
import type { RouteRecord, TripSearchResult } from '../types/booking';

function shiftYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export default function SearchResultsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = useMemo(() => getColomboTodayIso(), []);

  const qFrom = searchParams.get('from') || '';
  const qTo = searchParams.get('to') || '';
  const qDate = searchParams.get('date') || '';

  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [allStops, setAllStops] = useState<SearchStopRow[]>([]);
  const [trips, setTrips] = useState<TripSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [limit, setLimit] = useState(24);
  const reqRef = useRef(0);

  useEffect(() => {
    const cachedRoutes = loadCache<RouteRecord[]>('routes');
    if (cachedRoutes?.data?.length) setRoutes(cachedRoutes.data);
    const cachedStops = loadCache<SearchStopRow[]>('route_stops');
    if (cachedStops?.data?.length) setAllStops(cachedStops.data);
    if (!isSupabaseConfigured) return;
    supabase
      .from('routes')
      .select('id, origin, destination, distance_km, estimated_duration_mins, is_popular, is_active')
      .eq('is_active', true)
      .order('origin')
      .then(({ data }) => {
        if (data) {
          setRoutes(data as RouteRecord[]);
          saveCache('routes', data);
        }
      });
    supabase
      .from('route_stops')
      .select('route_id, stop_name, stop_order, is_boarding, is_dropping')
      .order('stop_order', { ascending: true })
      .then(({ data }) => {
        if (data) {
          setAllStops(data as SearchStopRow[]);
          saveCache('route_stops', data);
        }
      });
  }, []);

  const origins = useMemo(
    () => buildOriginOptions(routes, allStops, qFrom),
    [routes, allStops, qFrom]
  );

  const destinations = useMemo(
    () => buildDestinationOptions(routes, allStops, qFrom, qTo),
    [routes, allStops, qFrom, qTo]
  );

  const runSearch = useCallback(
    async (searchOrigin: string, searchDest: string, searchDate: string, searchLimit: number) => {
      const req = ++reqRef.current;
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }
      if (
        searchOrigin &&
        searchDest &&
        searchOrigin.toLowerCase() === searchDest.toLowerCase()
      ) {
        setError('Origin and destination cannot be the same.');
        setTrips([]);
        setLoading(false);
        return;
      }

      const cacheKey = `trips_${searchOrigin.toLowerCase()}_${searchDest.toLowerCase()}_${searchDate || 'any'}`;
      setError(null);
      setLoading(true);
      setUsingCache(false);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cached =
          loadCache<TripSearchResult[]>(cacheKey) || loadCache<TripSearchResult[]>('trips_latest');
        setLoading(false);
        if (cached?.data) {
          setTrips(cached.data);
          setUsingCache(true);
        } else {
          setTrips([]);
          setError('You are offline and no saved trips are cached yet.');
        }
        return;
      }

      const { data, error: rpcErr } = await supabase.rpc('search_trips', {
        p_origin: searchOrigin || null,
        p_destination: searchDest || null,
        p_date: searchDate || null,
        p_limit: searchLimit,
        p_offset: 0,
      });

      if (req !== reqRef.current) return;
      setLoading(false);
      if (rpcErr) {
        const cached =
          loadCache<TripSearchResult[]>(cacheKey) || loadCache<TripSearchResult[]>('trips_latest');
        if (cached?.data) {
          setTrips(cached.data);
          setUsingCache(true);
        } else {
          setTrips([]);
          setError(rpcErr.message);
        }
      } else {
        const list = (data as TripSearchResult[]) || [];
        setTrips(list);
        saveCache(cacheKey, list);
        saveCache('trips_latest', list);
      }
    },
    []
  );

  useEffect(() => {
    runSearch(qFrom, qTo, qDate, limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qFrom, qTo, qDate, runSearch]);

  const applyParams = (nextFrom: string, nextTo: string, nextDate: string) => {
    setLimit(24);
    const params: Record<string, string> = {};
    if (nextFrom) params.from = nextFrom;
    if (nextTo) params.to = nextTo;
    if (nextDate) params.date = nextDate;
    const same =
      nextFrom === qFrom && nextTo === qTo && nextDate === qDate;
    if (same) {
      runSearch(nextFrom, nextTo, nextDate, 24);
    } else {
      setSearchParams(params);
    }
  };

  const handleFromChange = (val: string) => {
    const nextTo = val && val.toLowerCase() === qTo.toLowerCase() ? '' : qTo;
    applyParams(val, nextTo, qDate);
  };

  const handleToChange = (val: string) => applyParams(qFrom, val, qDate);

  const handleDateChange = (val: string) => applyParams(qFrom, qTo, val);

  const handleSwap = () => applyParams(qTo, qFrom, qDate);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyParams(qFrom, qTo, qDate);
  };

  const stepDate = (delta: number) => {
    const next = shiftYmd(qDate || today, delta);
    if (next < today) return;
    handleDateChange(next);
  };

  const handleSelectTrip = (trip: TripSearchResult) => {
    const params = new URLSearchParams();
    if (qFrom) params.set('from', qFrom);
    if (qTo) params.set('to', qTo);
    if (qDate) params.set('date', qDate);
    const qs = params.toString();
    navigate(`/trips/${trip.trip_id}${qs ? `?${qs}` : ''}`);
  };

  const handleLoadMore = () => {
    const next = limit + 24;
    setLimit(next);
    runSearch(qFrom, qTo, qDate, next);
  };

  const dateText = qDate ? formatYmdColomboDate(qDate) : 'All dates';

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      {/* Heading + current searched date */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#34495e]">
            Search Results
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#2c3e50] sm:text-3xl">
            {qFrom || 'All Origins'} → {qTo || 'All Destinations'}
          </h1>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-[#2c3e50] px-4 py-2 text-xs font-bold text-[#ecf0f1] shadow-sm">
          <Calendar className="h-3.5 w-3.5 text-[#FDE68A]" />
          <span>{dateText}</span>
        </div>
      </div>

      {/* Route + editable date search bar */}
      <form
        onSubmit={handleSubmit}
        className="mt-4 rounded-3xl liquid-glass p-3 sm:p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,1.3fr)_auto] md:items-end">
          <div>
            <label
              htmlFor="search-from"
              className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#34495e]"
            >
              From
            </label>
            <div className="relative flex items-center">
              <MapPin className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#34495e]" />
              <select
                id="search-from"
                value={qFrom}
                onChange={(e) => handleFromChange(e.target.value)}
                className="h-11 w-full rounded-2xl border border-white/80 bg-white/70 pl-9 pr-3 text-sm font-bold text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
              >
                <option value="">All Origins</option>
                {origins.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap origin and destination"
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-[#2c3e50]/20 bg-white/70 text-[#2c3e50] transition-all hover:bg-white active:scale-95 md:mb-0.5"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <div>
            <label
              htmlFor="search-to"
              className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#34495e]"
            >
              To
            </label>
            <div className="relative flex items-center">
              <MapPin className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#34495e]" />
              <select
                id="search-to"
                value={qTo}
                onChange={(e) => handleToChange(e.target.value)}
                className="h-11 w-full rounded-2xl border border-white/80 bg-white/70 pl-9 pr-3 text-sm font-bold text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
              >
                <option value="">All Destinations</option>
                {destinations.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="search-date"
              className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#34495e]"
            >
              Journey Date
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepDate(-1)}
                disabled={(qDate || today) <= today}
                aria-label="Previous day"
                className="flex h-11 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#2c3e50]/15 bg-white/70 text-[#2c3e50] transition hover:bg-white active:scale-95 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                id="search-date"
                type="date"
                min={today}
                value={qDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="h-11 min-w-0 flex-1 rounded-2xl border border-[#2c3e50]/25 bg-white/85 px-3 text-sm font-extrabold text-[#2c3e50] focus:border-[#2c3e50] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepDate(1)}
                aria-label="Next day"
                className="flex h-11 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#2c3e50]/15 bg-white/70 text-[#2c3e50] transition hover:bg-white active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#2c3e50] px-6 text-sm font-bold text-[#ecf0f1] transition hover:bg-[#34495e] active:scale-95"
          >
            <Search className="h-4 w-4" />
            <span>Search</span>
          </button>
        </div>
      </form>

      {/* Results */}
      <div className="mt-5 space-y-3">
        {usingCache && (
          <div className="rounded-xl border border-amber-300/60 bg-amber-50/90 px-4 py-2 text-xs font-medium text-amber-900">
            Showing saved schedules from mobile cache. Reconnect to view live seat availability.
          </div>
        )}

        {loading ? (
          <BusLoader message={`Finding buses for ${dateText}…`} />
        ) : trips.length === 0 ? (
          <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/95 p-8 sm:p-10 text-center shadow-[0_12px_32px_rgba(245,158,11,0.18)]">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/25 text-amber-800 ring-1 ring-amber-400/50">
              <Calendar className="h-6 w-6" />
            </span>
            <p className="mt-3 font-display text-lg font-extrabold text-amber-950">
              {error || 'No buses available for this date'}
            </p>
            {qDate && (
              <p className="mt-1.5 inline-flex items-center rounded-full bg-amber-200/80 px-3 py-0.5 text-xs font-bold text-amber-950">
                {dateText}
              </p>
            )}
            <p className="mt-2 text-sm font-medium text-amber-900/85">
              Please choose another travel date or route above.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {qDate && qDate !== today && (
                <button
                  type="button"
                  onClick={() => handleDateChange(today)}
                  className="rounded-xl bg-[#2c3e50] px-4 py-2 text-xs font-bold text-[#ecf0f1] shadow-sm transition hover:bg-[#34495e] active:scale-95"
                >
                  Show Today
                </button>
              )}
              <button
                type="button"
                onClick={() => applyParams('', '', qDate)}
                className="rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-bold text-amber-950 transition hover:bg-amber-100 active:scale-95"
              >
                Clear Route Filter
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-xs font-semibold text-[#34495e]">
              {trips.length} coach{trips.length === 1 ? '' : 'es'} found for{' '}
              <span className="font-bold text-[#2c3e50]">{dateText}</span>
            </p>
            {trips.map((trip) => (
              <BusCard key={trip.trip_id} trip={trip} onSelect={handleSelectTrip} />
            ))}
            {trips.length >= limit && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  className="rounded-xl liquid-glass px-5 py-2.5 text-sm font-semibold text-[#2c3e50] transition hover:border-[#2c3e50] active:scale-95"
                >
                  Load More Buses
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
