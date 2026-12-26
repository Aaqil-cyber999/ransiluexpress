import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calendar,
  MapPin,
  Search,
  ChevronDown,
  Phone,
  Armchair,
  Zap,
  Wifi,
  Ticket,
  HelpCircle,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { loadCache, saveCache } from '../lib/cache';
import { getColomboTodayIso } from '../lib/format';
import {
  buildDestinationOptions,
  buildOriginOptions,
  type SearchStopRow,
} from '../lib/stopSearch';
import { BusCard } from '../components/BusCard';
import { BusLoader } from '../components/BusLoader';
import { EmergencyBanner } from '../components/EmergencyBanner';
import { useLanguage } from '../context/LanguageContext';
import type { RouteRecord, TripSearchResult } from '../types/booking';

export default function HomePage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const today = useMemo(() => getColomboTodayIso(), []);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [allStops, setAllStops] = useState<SearchStopRow[]>([]);
  const [origin, setOrigin] = useState(searchParams.get('from') || 'Gampola');
  const [destination, setDestination] = useState(searchParams.get('to') || 'Colombo');
  const [date, setDate] = useState(searchParams.get('date') || today);

  const [trips, setTrips] = useState<TripSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showingDefaultNext, setShowingDefaultNext] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(12);
  const [swapped, setSwapped] = useState(false);
  const [usingCache, setUsingCache] = useState(false);

  // Hydrate routes from mobile cache immediately, then refresh from Supabase
  useEffect(() => {
    const cachedRoutes = loadCache<RouteRecord[]>('routes');
    if (cachedRoutes?.data?.length) {
      setRoutes(cachedRoutes.data);
    }
    const cachedStops = loadCache<SearchStopRow[]>('route_stops');
    if (cachedStops?.data?.length) {
      setAllStops(cachedStops.data);
    }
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
    () => buildOriginOptions(routes, allStops, origin),
    [routes, allStops, origin]
  );

  const destinations = useMemo(
    () => buildDestinationOptions(routes, allStops, origin, destination),
    [routes, allStops, origin, destination]
  );

  const popularRoutes = useMemo(() => {
    const priority = ['gampola->colombo', 'kandy->colombo', 'colombo->kandy', 'colombo->gampola'];
    return [...routes]
      .filter((r) => r.is_popular)
      .sort((a, b) => {
        const keyA = `${a.origin.toLowerCase()}->${a.destination.toLowerCase()}`;
        const keyB = `${b.origin.toLowerCase()}->${b.destination.toLowerCase()}`;
        const idxA = priority.indexOf(keyA);
        const idxB = priority.indexOf(keyB);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return keyA.localeCompare(keyB);
      })
      .slice(0, 6);
  }, [routes]);

  const runSearch = async (
    searchOrigin: string,
    searchDest: string,
    searchDate: string,
    searchLimit = 12
  ) => {
    if (!isSupabaseConfigured) return;
    if (searchOrigin && searchDest && searchOrigin.toLowerCase() === searchDest.toLowerCase()) {
      setError('Origin and destination cannot be the same.');
      return;
    }

    const cacheKey = `trips_${searchOrigin.toLowerCase()}_${searchDest.toLowerCase()}_${searchDate || 'any'}`;
    setError(null);
    setLoading(true);
    setSearched(true);
    setUsingCache(false);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = loadCache<TripSearchResult[]>(cacheKey) || loadCache<TripSearchResult[]>('trips_latest');
      setLoading(false);
      if (cached?.data) {
        setTrips(cached.data);
        setUsingCache(true);
      } else {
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

    setLoading(false);
    if (rpcErr) {
      const cached = loadCache<TripSearchResult[]>(cacheKey) || loadCache<TripSearchResult[]>('trips_latest');
      if (cached?.data) {
        setTrips(cached.data);
        setUsingCache(true);
      } else {
        setError(rpcErr.message);
        setTrips([]);
      }
    } else {
      const list = (data as TripSearchResult[]) || [];
      setTrips(list);
      saveCache(cacheKey, list);
      saveCache('trips_latest', list);
    }
  };

  // Preload next available upcoming departures by default (no empty "no buses today" state)
  useEffect(() => {
    const qFrom = searchParams.get('from') || '';
    const qTo = searchParams.get('to') || '';
    const qDate = searchParams.get('date') || '';
    const hasFilter = Boolean(qFrom || qTo || qDate);
    setOrigin(qFrom || 'Gampola');
    setDestination(qTo || 'Colombo');
    setDate(qDate || today);
    setShowingDefaultNext(!hasFilter);
    runSearch(qFrom, qTo, hasFilter ? qDate : '', limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToResults = (target: 'section' | 'buses' = 'section') => {
    window.requestAnimationFrame(() => {
      const el =
        (target === 'buses' ? document.getElementById('results-list') : null) ||
        document.getElementById('results-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const goToSearch = (from: string, to: string, journeyDate: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (journeyDate) params.set('date', journeyDate);
    const qs = params.toString();
    navigate(`/search${qs ? `?${qs}` : ''}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveFrom = origin || 'Gampola';
    const effectiveTo = destination || 'Colombo';
    if (effectiveFrom && effectiveTo && effectiveFrom.toLowerCase() === effectiveTo.toLowerCase()) {
      setError('Origin and destination cannot be the same.');
      return;
    }
    setOrigin(effectiveFrom);
    setDestination(effectiveTo);
    goToSearch(effectiveFrom, effectiveTo, date);
  };

  const handleSwap = () => {
    const nextOrigin = !origin && !destination ? 'Colombo' : destination;
    const nextDest = !origin && !destination ? 'Gampola' : origin;
    setOrigin(nextOrigin);
    setDestination(nextDest);
    setSwapped((s) => !s);
    if (nextOrigin || nextDest) {
      goToSearch(nextOrigin, nextDest, date);
    }
  };

  const handleQuickRoute = (from: string, to: string) => {
    setOrigin(from);
    setDestination(to);
    goToSearch(from, to, date);
  };

  return (
    <div className="relative">
      {/* FULL-SCREEN SCENIC HERO */}
      <section className="hero-section-responsive relative w-full flex flex-col justify-between overflow-hidden bg-[#2c3e50]">
        <img
          src="https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/hero/user-highway-bus-hd.jpg"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallback) {
              img.dataset.fallback = 'webp';
              img.src = `${import.meta.env.BASE_URL}images/hero-bus.webp`;
            } else if (img.dataset.fallback === 'webp') {
              img.dataset.fallback = 'jpg';
              img.src = `${import.meta.env.BASE_URL}images/hero-bus.jpg`;
            }
          }}
          alt="Ransilu Express coach on a sunlit Sri Lankan highway"
          width={2560}
          height={1707}
          decoding="sync"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full min-w-full object-cover object-[12%_center] md:object-center [image-rendering:auto]"
        />
        {/* Gentle bottom vignette so the sunlit sky & coach reach cleanly to the very top */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#2c3e50]/15 via-transparent to-[#2c3e50]/65" />

        {/* TOP: Clean Floating Editorial Title */}
        <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pt-[calc(6rem+env(safe-area-inset-top))] sm:px-6 sm:pt-[calc(7rem+env(safe-area-inset-top))] text-center animate-fade-in">
          <EmergencyBanner />
          <div className="inline-flex items-center justify-center rounded-lg border-y border-[#FDE68A]/75 bg-[#0F172A]/40 px-4 sm:px-5 py-1.5 backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.3)]">
            <p className="whitespace-nowrap font-display text-[11px] sm:text-sm font-extrabold uppercase tracking-[0.18em] sm:tracking-[0.28em] text-[#FEF9C3] drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]">
              {t('hero_badge')}
            </p>
          </div>
          <h1 className="hero-title-fluid mt-3 font-display font-extrabold tracking-tight drop-shadow-[0_2px_12px_rgba(15,23,42,0.5)]">
            <span className="text-white">
              {t('hero_title_1')}{' '}
            </span>
            <span className="font-editorial italic font-normal bg-gradient-to-r from-[#FEF9C3] via-[#FDE047] to-[#F59E0B] bg-clip-text text-transparent">
              {t('hero_title_2')}
            </span>
          </h1>
          <p className="hero-subtitle-fluid mx-auto mt-3 max-w-xl font-bold text-white/95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
            {t('hero_subtitle')}
          </p>
        </div>

        {/* MIDDLE: Floating Liquid Glass Search Pill */}
        <div className="relative z-10 mt-7 md:mt-16 lg:mt-28 mb-auto mx-auto w-full max-w-sm md:max-w-5xl px-4 sm:px-6">
          <form
            onSubmit={handleSubmit}
            className="hero-search-pill relative rounded-3xl md:rounded-full bg-transparent border border-white/30 p-2 md:p-1.5"
          >
            <div className="relative z-10 grid grid-cols-1 gap-1.5 md:gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
              {/* From */}
              <div className="hero-field-shell relative flex h-10 sm:h-12 w-full items-center rounded-2xl md:rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] pl-3.5 pr-2">
                <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-white drop-shadow" />
                <span className="ml-1.5 shrink-0 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white/85 [text-shadow:0_1px_4px_rgba(0,0,0,0.75)]">
                  {t('search_from')}:
                </span>
                <select
                  id="from-select"
                  aria-label="Departure location"
                  value={origin}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOrigin(val);
                    if (val && val.toLowerCase() === destination.toLowerCase()) setDestination('');
                  }}
                  className="h-full w-full min-w-0 bg-transparent pl-1.5 pr-1 text-sm sm:text-base font-bold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.75)] focus:outline-none [&>option]:text-[#2c3e50] [&>option]:bg-white"
                >
                  {origins.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </div>

              {/* Swap */}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleSwap}
                  aria-label="Swap origin and destination"
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-white/50 bg-white/15 backdrop-blur-md text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] hover:bg-white/30 transition-all"
                >
                  <ArrowLeftRight className={`h-3 w-3 sm:h-3.5 sm:w-3.5 transition-transform duration-300 ${swapped ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {/* To */}
              <div className="hero-field-shell relative flex h-10 sm:h-12 w-full items-center rounded-2xl md:rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] pl-3.5 pr-2">
                <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-white drop-shadow" />
                <span className="ml-1.5 shrink-0 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white/85 [text-shadow:0_1px_4px_rgba(0,0,0,0.75)]">
                  {t('search_to')}:
                </span>
                <select
                  id="to-select"
                  aria-label="Destination location"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="h-full w-full min-w-0 bg-transparent pl-1.5 pr-1 text-sm sm:text-base font-bold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.75)] focus:outline-none [&>option]:text-[#2c3e50] [&>option]:bg-white"
                >
                  {destinations.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Date */}
              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-3.5 h-3.5 w-3.5 sm:h-4 sm:w-4 text-white drop-shadow" />
                <input
                  id="journey-date"
                  type="date"
                  aria-label="Journey date"
                  min={today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 sm:h-12 w-full rounded-2xl md:rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md pl-9 pr-3 text-sm sm:text-base font-bold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.75)] border border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] [color-scheme:dark] focus:bg-[#2c3e50]/65 focus:outline-none"
                />
              </div>

              {/* Search CTA */}
              <button
                type="submit"
                disabled={loading}
                className="flex h-10 sm:h-12 w-full md:w-auto items-center justify-center gap-2 rounded-2xl md:rounded-full bg-white/25 hover:bg-white/40 backdrop-blur-md border border-white/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] px-7 text-sm sm:text-base font-bold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.75)] disabled:opacity-60 transition-all"
              >
                <Search className="h-4 w-4" />
                <span>{loading ? t('searching') : t('search_btn')}</span>
              </button>
            </div>
          </form>

          {error && (
            <p className="mt-3 text-center text-xs font-semibold text-red-200 drop-shadow">{error}</p>
          )}

          {/* View Departures Trigger */}
          <div className="mt-4 flex items-center justify-center">
            <button
              type="button"
              onClick={() => scrollToResults('buses')}
              className="inline-flex items-center gap-1 rounded-full bg-white/18 hover:bg-white/30 backdrop-blur-xl border border-[#FDE68A]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] px-3.5 py-1.5 text-xs font-semibold text-[#FDE68A] transition-all"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              <span>{searched ? `${t('view_buses')} (${trips.length})` : t('view_departures')}</span>
            </button>
          </div>
        </div>

        {/* BOTTOM: Subtle Dispatch Line */}
        <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-6 sm:px-6 sm:pb-8">
          <div className="flex items-center justify-center gap-2 text-[11px] text-[#ecf0f1]/85 drop-shadow">
            <Phone className="h-3 w-3 text-[#FDE68A]" />
            <span>24/7 Dispatch: +94 11 234 5678 · Live 2×2 Seat Maps</span>
          </div>
        </div>
      </section>

      {/* INLINE BUS SELECTION SECTION BELOW HERO */}
      <section id="results-section" className="mx-auto max-w-6xl px-4 py-10 pb-16 sm:px-6 scroll-mt-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#bdc3c7]/70 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#2c3e50]">
              {showingDefaultNext
                ? 'Next Available Buses'
                : origin || destination
                  ? `${origin || 'All Origins'} → ${destination || 'All Destinations'}`
                  : 'Available Departures'}
            </h2>
            <p className="text-xs text-[#34495e]">
              {showingDefaultNext ? 'Upcoming departures' : date || 'Upcoming'} · {searched ? `${trips.length} scheduled coaches` : 'Loading live schedule…'}
            </p>
          </div>

          {/* Horizontal Route Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => handleQuickRoute('', '')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-all ${!origin && !destination
                ? 'bg-[#2c3e50] text-[#ecf0f1] border-[#2c3e50]'
                : 'liquid-glass text-[#2c3e50] hover:border-[#2c3e50]'
                }`}
            >
              All Routes
            </button>
            {popularRoutes.map((r) => {
              const active =
                origin.toLowerCase() === r.origin.toLowerCase() &&
                destination.toLowerCase() === r.destination.toLowerCase();
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleQuickRoute(r.origin, r.destination)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-all ${active
                    ? 'bg-[#2c3e50] text-[#ecf0f1] border-[#2c3e50]'
                    : 'liquid-glass text-[#2c3e50] hover:border-[#2c3e50]'
                    }`}
                >
                  {r.origin} → {r.destination}
                </button>
              );
            })}
          </div>
        </div>

        <div id="results-list" className="mt-5 space-y-3 scroll-mt-24">
          {usingCache && (
            <div className="rounded-xl border border-amber-300/60 bg-amber-50/90 px-4 py-2 text-xs font-medium text-amber-900">
              Showing saved schedules from mobile cache. Reconnect to view live seat availability.
            </div>
          )}

          {loading ? (
            <BusLoader message="Finding available coaches…" />
          ) : trips.length === 0 ? (
            <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/95 p-8 sm:p-10 text-center shadow-[0_12px_32px_rgba(245,158,11,0.18)]">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/25 text-amber-800 ring-1 ring-amber-400/50">
                <Calendar className="h-6 w-6" />
              </span>
              <p className="mt-3 font-display text-lg font-extrabold text-amber-950">
                {t('no_buses')}
              </p>
              {date && (
                <p className="mt-1.5 inline-flex items-center rounded-full bg-amber-200/80 px-3 py-0.5 text-xs font-bold text-amber-950">
                  {date}
                </p>
              )}
              <p className="mt-2 text-sm font-medium text-amber-900/85">
                {t('no_buses_sub')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setOrigin('');
                  setDestination('');
                  setDate('');
                  setSearchParams({});
                  runSearch('', '', '', limit);
                }}
                className="mt-5 rounded-xl bg-[#2c3e50] px-5 py-2.5 text-xs font-bold text-[#ecf0f1] shadow-sm transition hover:bg-[#34495e] active:scale-95"
              >
                {t('show_all_departures')}
              </button>
            </div>
          ) : (
            <>
              {trips.map((trip) => (
                <BusCard
                  key={trip.trip_id}
                  trip={trip}
                  onSelect={(t) => navigate(`/trips/${t.trip_id}`)}
                />
              ))}
              {trips.length >= limit && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      const next = limit + 12;
                      setLimit(next);
                      runSearch(origin, destination, date, next);
                    }}
                    className="rounded-xl liquid-glass px-5 py-2.5 text-sm font-semibold text-[#2c3e50] hover:border-[#2c3e50]"
                  >
                    {t('load_more')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Popular Sri Lankan Routes */}
      {popularRoutes.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <h2 className="font-display text-lg font-bold tracking-tight text-[#2c3e50]">
            {t('popular_routes')}
          </h2>
          <p className="mt-0.5 text-xs text-[#34495e]">
            {t('popular_routes_sub')}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {popularRoutes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleQuickRoute(r.origin, r.destination)}
                className="flex items-center justify-between rounded-2xl liquid-glass p-4 text-left hover:-translate-y-0.5 hover:border-[#2c3e50] hover:shadow-md transition-all"
              >
                <div>
                  <p className="text-sm font-bold text-[#2c3e50]">
                    {r.origin} → {r.destination}
                  </p>
                  <p className="mt-0.5 text-xs text-[#34495e]">
                    {r.distance_km ? `${r.distance_km} km` : 'Intercity'}{' '}
                    {r.estimated_duration_mins ? `· ~${Math.round(r.estimated_duration_mins / 60)}h` : ''}
                  </p>
                </div>
                <span className="rounded-lg bg-[#2c3e50] px-2.5 py-1 text-xs font-semibold text-[#ecf0f1]">
                  {t('view')}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* How Booking Works */}
      <section id="help-section" className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 scroll-mt-20">
        <div className="rounded-2xl liquid-glass p-6 sm:p-8">
          <h2 className="font-display text-lg font-bold tracking-tight text-[#2c3e50]">
            {t('how_it_works')}
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div className="space-y-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#2c3e50] text-xs font-bold text-[#ecf0f1]">
                1
              </span>
              <h3 className="text-sm font-semibold text-[#2c3e50]">{t('step1_title')}</h3>
              <p className="text-xs leading-relaxed text-[#34495e]">
                {t('step1_desc')}
              </p>
            </div>
            <div className="space-y-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#2c3e50] text-xs font-bold text-[#ecf0f1]">
                2
              </span>
              <h3 className="text-sm font-semibold text-[#2c3e50]">{t('step2_title')}</h3>
              <p className="text-xs leading-relaxed text-[#34495e]">
                {t('step2_desc')}
              </p>
            </div>
            <div className="space-y-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#2c3e50] text-xs font-bold text-[#ecf0f1]">
                3
              </span>
              <h3 className="text-sm font-semibold text-[#2c3e50]">{t('step3_title')}</h3>
              <p className="text-xs leading-relaxed text-[#34495e]">
                {t('step3_desc')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Fleet Standards & Passenger Guidelines */}
      <section className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl liquid-glass p-6">
            <h2 className="font-display text-base font-bold text-[#2c3e50]">{t('fleet_title')}</h2>
            <p className="mt-1 text-xs text-[#34495e]">
              {t('fleet_sub')}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 p-3">
                <Armchair className="h-4 w-4 text-[#2c3e50]" />
                <span className="font-medium text-[#2c3e50]">2×2 Reclining Seats</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 p-3">
                <Zap className="h-4 w-4 text-[#2c3e50]" />
                <span className="font-medium text-[#2c3e50]">USB Charging Ports</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 p-3">
                <Wifi className="h-4 w-4 text-[#2c3e50]" />
                <span className="font-medium text-[#2c3e50]">Onboard Wi-Fi (Select)</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 p-3">
                <Ticket className="h-4 w-4 text-[#2c3e50]" />
                <span className="font-medium text-[#2c3e50]">Verified E-Tickets</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl liquid-glass-dark p-6 text-[#ecf0f1]">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-[#FDE68A]" />
              <h2 className="font-display text-base font-bold text-[#ecf0f1]">{t('guidelines_title')}</h2>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-[#ecf0f1]/90">
              <li>• Arrive at your selected boarding point at least 15 minutes before departure.</li>
              <li>• Seat holds remain reserved for 15 minutes while you complete passenger details.</li>
              <li>• Present your <code className="font-mono font-semibold text-[#FDE68A]">RE-XXXXXX</code> booking reference and NIC/ID to the conductor.</li>
              <li>• Need assistance? Call our 24/7 hotline at <span className="font-semibold text-white">+94 11 234 5678</span>.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
