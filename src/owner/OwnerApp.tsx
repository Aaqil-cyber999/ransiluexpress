import { useEffect, useMemo, useState } from 'react';
import { Bus, CalendarClock, Check, FileDown, Home, MapPin, MoreHorizontal, Ticket } from 'lucide-react';
import type { UserProfile } from '../types/booking';
import { supabase } from '../lib/supabase';
import { exportOwnerBookingsPdf, type OwnerPdfBookingRow } from './conductorExport';
import { Sheet } from './OwnerUi';
import { OwnerHome } from './OwnerHome';
import { OwnerBookings } from './OwnerBookings';
import { OwnerTrips } from './OwnerTrips';
import { OwnerMore } from './OwnerMore';
import { OwnerBuses } from './OwnerBuses';
import { OwnerBookingCharges } from './OwnerBookingCharges';

type TabId = 'home' | 'bookings' | 'trips' | 'more' | 'buses' | 'charges';

const TABS: Array<{ id: TabId; label: string; icon: typeof Ticket }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'trips', label: 'Trips', icon: CalendarClock },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

interface RawExportBooking {
  booking_ref: string;
  customer_name: string | null;
  customer_phone: string | null;
  boarding_stop: string | null;
  total_amount_lkr: number;
  status: string;
  created_at: string;
  trips: {
    departure_time: string;
    routes: { id: string; origin: string; destination: string } | null;
  } | null;
  seat_reservations: Array<{ seat_number: string; status: string }> | null;
  payments: Array<{ status: string }> | null;
}

interface RouteOption {
  id: string;
  label: string;
}

function colomboYmd(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function OwnerApp({ profile, onSignOut }: { profile: UserProfile; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<TabId>('home');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [loadingPdfData, setLoadingPdfData] = useState(false);
  const [allRoutes, setAllRoutes] = useState<RouteOption[]>([]);
  const [allBookings, setAllBookings] = useState<RawExportBooking[]>([]);

  const [selectedRouteId, setSelectedRouteId] = useState<string>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'paid'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'custom'>('all');
  const [customDate, setCustomDate] = useState(() => colomboYmd(new Date().toISOString()));

  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const headerLabel =
    tab === 'buses' ? 'Buses' : tab === 'charges' ? 'Booking Charges' : current.label;
  const initial = (profile.full_name || profile.email || 'A').trim().slice(0, 1).toUpperCase();

  const openPdfSheet = async () => {
    setPdfOpen(true);
    setLoadingPdfData(true);
    const [routesRes, bookingsRes] = await Promise.all([
      supabase
        .from('routes')
        .select('id, origin, destination')
        .eq('is_active', true)
        .order('origin'),
      supabase
        .from('bookings')
        .select(
          'booking_ref, customer_name, customer_phone, boarding_stop, total_amount_lkr, status, created_at, trips!bookings_trip_id_fkey(departure_time, routes(id, origin, destination)), seat_reservations(seat_number, status), payments(status)'
        )
        .in('status', ['confirmed', 'awaiting_payment', 'payment_verifying', 'held'])
        .order('created_at', { ascending: false })
        .limit(300),
    ]);

    if (routesRes.data) {
      setAllRoutes(
        routesRes.data.map((r: any) => ({
          id: r.id,
          label: `${r.origin} → ${r.destination}`,
        }))
      );
    }
    if (bookingsRes.data) {
      setAllBookings(bookingsRes.data as unknown as RawExportBooking[]);
    }
    setLoadingPdfData(false);
  };

  useEffect(() => {
    if (!pdfOpen) return;
    setSelectedRouteId('all');
  }, [pdfOpen]);

  const todayYmd = useMemo(() => colomboYmd(new Date().toISOString()), []);

  const filteredBookings = useMemo(() => {
    return allBookings.filter((b) => {
      const routeId = b.trips?.routes?.id;
      if (selectedRouteId !== 'all' && routeId !== selectedRouteId) return false;
      const isPaid = (b.payments || []).some((p) => p.status === 'verified');
      if (payFilter === 'paid' && !isPaid) return false;
      if (dateFilter !== 'all' && b.trips?.departure_time) {
        const depDay = colomboYmd(b.trips.departure_time);
        if (dateFilter === 'today' && depDay !== todayYmd) return false;
        if (dateFilter === 'custom' && customDate && depDay !== customDate) return false;
      }
      return true;
    });
  }, [allBookings, selectedRouteId, payFilter, dateFilter, customDate, todayYmd]);

  const routeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of allBookings) {
      const rid = b.trips?.routes?.id;
      if (!rid) continue;
      counts.set(rid, (counts.get(rid) || 0) + 1);
    }
    return counts;
  }, [allBookings]);

  const handleGeneratePdf = () => {
    const selectedLabel =
      selectedRouteId === 'all'
        ? 'All Routes'
        : allRoutes.find((r) => r.id === selectedRouteId)?.label || 'Selected Route';

    const payText = payFilter === 'all' ? 'All active bookings' : 'Card paid only';

    const dateText =
      dateFilter === 'all'
        ? 'All dates'
        : dateFilter === 'today'
        ? `Today (${todayYmd})`
        : customDate || 'All dates';

    const rows: OwnerPdfBookingRow[] = filteredBookings.map((b) => {
      const trip = b.trips;
      const route = trip?.routes ? `${trip.routes.origin} → ${trip.routes.destination}` : '—';
      const seats = (b.seat_reservations || [])
        .filter((s) => s.status === 'confirmed' || s.status === 'held')
        .map((s) => s.seat_number)
        .join(', ');
      const paid = (b.payments || []).some((p) => p.status === 'verified');
      return {
        ref: b.booking_ref || '—',
        route,
        boardingPoint: b.boarding_stop || '—',
        passenger: b.customer_name || 'Guest',
        phone: b.customer_phone || '—',
        seats,
        amountLkr: Number(b.total_amount_lkr) || 0,
        status: b.status || 'confirmed',
        paid,
      };
    });

    exportOwnerBookingsPdf(
      selectedRouteId === 'all' ? 'All Routes — Active Bookings' : `${selectedLabel} — Bookings`,
      `${payText} · ${dateText} · ${rows.length} booking${rows.length === 1 ? '' : 's'}`,
      rows
    );
    setPdfOpen(false);
  };

  const pillBase =
    'relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[9px] font-bold transition-all duration-200 active:scale-90 sm:min-w-[68px] sm:px-3.5 sm:text-[10px]';

  return (
    <div
      className="min-h-screen text-[#022B3A]"
      style={{
        background:
          'linear-gradient(160deg, #FFFFFF 0%, #E1E5F2 45%, #BFDBF7 100%)',
      }}
    >
      <div className="flex min-h-screen flex-col">
        {/* Coolors Palette Header (#022B3A · #1F7A8C · #BFDBF7 · #E1E5F2 · #FFFFFF) */}
        <header className="sticky top-0 z-30 border-b border-[#BFDBF7]/40 bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] pt-[env(safe-area-inset-top)] text-white shadow-[0_8px_24px_rgba(2,43,58,0.2)]">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-white px-2 py-1 shadow-sm">
                <img
                  src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
                  alt="Ransilu Express"
                  className="h-7 w-auto object-contain"
                />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#BFDBF7]">
                  Ransilu Express · Owner
                </p>
                <h1 className="truncate text-[17px] font-extrabold leading-tight tracking-tight text-white">
                  {headerLabel}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={openPdfSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-[#022B3A] shadow-sm transition hover:bg-[#E1E5F2] active:scale-95"
                title="Export bookings as PDF with route filter"
              >
                <FileDown className="h-3.5 w-3.5 text-[#1F7A8C]" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('more')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#BFDBF7]/60 bg-white/15 text-xs font-extrabold text-white transition hover:bg-white/25 active:scale-90"
                aria-label="Account and more"
                title={profile.full_name || profile.email}
              >
                {initial}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-36 pt-5 sm:px-6 sm:pt-6">
          {tab === 'home' && (
            <OwnerHome
              onOpenTab={(t) => setTab(t)}
              onExportPdf={openPdfSheet}
              exportingPdf={loadingPdfData}
            />
          )}
          {tab === 'bookings' && <OwnerBookings profile={profile} />}
          {tab === 'trips' && <OwnerTrips profile={profile} />}
          {tab === 'more' && (
            <OwnerMore profile={profile} onSignOut={onSignOut} onOpenTab={(t) => setTab(t)} />
          )}
          {tab === 'buses' && <OwnerBuses profile={profile} onBack={() => setTab('more')} />}
          {tab === 'charges' && <OwnerBookingCharges onBack={() => setTab('home')} />}
        </main>

        {/* Floating Bottom Navigation Pill */}
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <nav
            aria-label="Owner sections"
            className="pointer-events-auto flex w-full max-w-lg items-center gap-0.5 rounded-full border border-[#BFDBF7]/30 bg-gradient-to-r from-[#022B3A]/95 to-[#1F7A8C]/95 p-1.5 text-[#E1E5F2] shadow-[0_16px_42px_rgba(2,43,58,0.34),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active =
                tab === t.id ||
                (t.id === 'more' && tab === 'buses') ||
                (t.id === 'home' && tab === 'charges');
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`${pillBase} ${
                    active
                      ? 'bg-[#BFDBF7] text-[#022B3A] shadow-[0_4px_14px_rgba(191,219,247,0.35)]'
                      : 'text-[#E1E5F2] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={active ? 2.5 : 2} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Route-Aware Export Bookings PDF Sheet */}
        <Sheet
          open={pdfOpen}
          onClose={() => setPdfOpen(false)}
          title="Export Bookings PDF"
          subtitle="Choose which route, date, and payment status to include"
        >
          {loadingPdfData ? (
            <div className="space-y-2.5 py-6 text-center text-xs font-semibold text-slate-500">
              Loading routes &amp; bookings…
            </div>
          ) : (
            <div className="space-y-4">
              {/* 1. Select Route */}
              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#1F7A8C]">
                  1. Select Route
                </p>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedRouteId('all')}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                      selectedRouteId === 'all'
                        ? 'border-[#1F7A8C] bg-[#BFDBF7]/45 text-[#022B3A] ring-2 ring-[#1F7A8C]/15'
                        : 'border-[#E1E5F2] bg-white text-[#022B3A] hover:bg-[#E1E5F2]/50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-[#1F7A8C]" />
                      All Routes Combined
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="rounded-full bg-[#E1E5F2] px-2 py-0.5 text-[10px] font-extrabold text-[#022B3A]">
                        {allBookings.length}
                      </span>
                      {selectedRouteId === 'all' && <Check className="h-4 w-4 text-[#1F7A8C]" />}
                    </span>
                  </button>

                  {allRoutes.map((r) => {
                    const active = selectedRouteId === r.id;
                    const count = routeCounts.get(r.id) || 0;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRouteId(r.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                          active
                            ? 'border-[#1F7A8C] bg-[#BFDBF7]/45 text-[#022B3A] ring-2 ring-[#1F7A8C]/15'
                            : 'border-[#E1E5F2] bg-white text-[#022B3A] hover:bg-[#E1E5F2]/50'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Bus className="h-3.5 w-3.5 shrink-0 text-[#1F7A8C]" />
                          <span className="truncate">{r.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="rounded-full bg-[#E1E5F2] px-2 py-0.5 text-[10px] font-extrabold text-[#022B3A]">
                            {count}
                          </span>
                          {active && <Check className="h-4 w-4 text-[#1F7A8C]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Date Filter */}
              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#1F7A8C]">
                  2. Journey Date
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Dates' },
                      { id: 'today', label: 'Today' },
                      { id: 'custom', label: 'Pick Date' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDateFilter(opt.id)}
                      className={`h-9 rounded-xl border text-xs font-bold transition ${
                        dateFilter === opt.id
                          ? 'border-[#022B3A] bg-[#022B3A] text-white'
                          : 'border-[#BFDBF7] bg-white text-[#022B3A] hover:bg-[#E1E5F2]/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {dateFilter === 'custom' && (
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="mt-2 h-10 w-full rounded-xl border border-[#BFDBF7] bg-white px-3 text-xs font-semibold text-[#022B3A] focus:border-[#1F7A8C] focus:outline-none"
                  />
                )}
              </div>

              {/* 3. Payment Filter */}
              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#1F7A8C]">
                  3. Payment Filter
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Bookings' },
                      { id: 'paid', label: 'Card Paid Only' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPayFilter(opt.id)}
                      className={`h-9 rounded-xl border text-xs font-bold transition ${
                        payFilter === opt.id
                          ? 'border-[#1F7A8C] bg-[#1F7A8C] text-white'
                          : 'border-[#BFDBF7] bg-white text-[#022B3A] hover:bg-[#E1E5F2]/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Export CTA */}
              <button
                type="button"
                disabled={filteredBookings.length === 0}
                onClick={handleGeneratePdf}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] text-sm font-extrabold text-white shadow-md transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <FileDown className="h-4 w-4 text-[#BFDBF7]" />
                <span>
                  {filteredBookings.length === 0
                    ? 'No matching bookings'
                    : `Export PDF (${filteredBookings.length} booking${filteredBookings.length === 1 ? '' : 's'})`}
                </span>
              </button>
            </div>
          )}
        </Sheet>
      </div>
    </div>
  );
}
