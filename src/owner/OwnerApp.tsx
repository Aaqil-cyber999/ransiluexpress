import { useState } from 'react';
import { Bus, CalendarClock, FileDown, Home, MoreHorizontal, Ticket } from 'lucide-react';
import type { UserProfile } from '../types/booking';
import { supabase } from '../lib/supabase';
import { formatDateTime } from '../admin/adminUtils';
import { exportOwnerBookingsPdf, type OwnerPdfBookingRow } from './conductorExport';
import { OwnerHome } from './OwnerHome';
import { OwnerBookings } from './OwnerBookings';
import { OwnerTrips } from './OwnerTrips';
import { OwnerMore } from './OwnerMore';
import { OwnerBuses } from './OwnerBuses';

type TabId = 'home' | 'bookings' | 'trips' | 'more' | 'buses';

const TABS: Array<{ id: TabId; label: string; icon: typeof Ticket }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'trips', label: 'Trips', icon: CalendarClock },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

export function OwnerApp({ profile, onSignOut }: { profile: UserProfile; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<TabId>('home');
  const [exportingPdf, setExportingPdf] = useState(false);

  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const headerLabel = tab === 'buses' ? 'Buses' : current.label;
  const initial = (profile.full_name || profile.email || 'A').trim().slice(0, 1).toUpperCase();

  const handleQuickPdfExport = async () => {
    setExportingPdf(true);
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select(
          'booking_ref, customer_name, customer_phone, total_amount_lkr, status, created_at, trips!bookings_trip_id_fkey(departure_time, routes(origin, destination)), seat_reservations(seat_number, status), payments(status)'
        )
        .eq('status', 'confirmed')
        .order('created_at', { ascending: false })
        .limit(150);

      if (error) {
        window.alert(`Could not load bookings for PDF: ${error.message}`);
        return;
      }

      const rows: OwnerPdfBookingRow[] = (data || []).map((b: any) => {
        const trip = b.trips;
        const route = trip?.routes ? `${trip.routes.origin} → ${trip.routes.destination}` : '—';
        const seats = (b.seat_reservations || [])
          .filter((s: any) => s.status === 'confirmed')
          .map((s: any) => s.seat_number)
          .join(', ');
        const paid = (b.payments || []).some((p: any) => p.status === 'verified');
        return {
          ref: b.booking_ref || '—',
          route,
          departure: trip?.departure_time ? formatDateTime(trip.departure_time) : '—',
          passenger: b.customer_name || 'Guest',
          phone: b.customer_phone || '—',
          seats,
          amountLkr: Number(b.total_amount_lkr) || 0,
          status: b.status || 'confirmed',
          paid,
        };
      });

      exportOwnerBookingsPdf(
        'All Confirmed Bookings',
        `Owner quick export · ${rows.length} confirmed booking${rows.length === 1 ? '' : 's'}`,
        rows
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const pillBase =
    'relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[9px] font-bold transition-all duration-200 active:scale-90 sm:min-w-[68px] sm:px-3.5 sm:text-[10px]';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#eef4fb] via-[#f8fafc] to-[#e8f0f9] text-slate-900">
      <div className="flex min-h-screen flex-col">
        {/* Rich Sapphire-Navy Owner Header with 1-Tap PDF Export */}
        <header className="sticky top-0 z-30 bg-gradient-to-r from-[#0f172a] via-[#1e3a5f] to-[#0f2942] pt-[env(safe-area-inset-top)] text-white shadow-[0_8px_28px_rgba(15,23,42,0.22)]">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FDE68A] text-[#0f172a] shadow-sm">
                <Bus className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#FDE68A]">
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
                disabled={exportingPdf}
                onClick={handleQuickPdfExport}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FDE68A] to-[#F59E0B] px-3.5 text-xs font-extrabold text-[#0f172a] shadow-sm transition hover:brightness-105 active:scale-95 disabled:opacity-60"
                title="Export all confirmed bookings as PDF"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>{exportingPdf ? 'Preparing…' : 'Export PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('more')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/15 text-xs font-extrabold text-white transition hover:bg-white/25 active:scale-90"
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
              onExportPdf={handleQuickPdfExport}
              exportingPdf={exportingPdf}
            />
          )}
          {tab === 'bookings' && <OwnerBookings profile={profile} />}
          {tab === 'trips' && <OwnerTrips profile={profile} />}
          {tab === 'more' && (
            <OwnerMore profile={profile} onSignOut={onSignOut} onOpenTab={(t) => setTab(t)} />
          )}
          {tab === 'buses' && <OwnerBuses profile={profile} onBack={() => setTab('more')} />}
        </main>

        {/* Minimal Floating Bottom Navigation Pill */}
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <nav
            aria-label="Owner sections"
            className="pointer-events-auto flex w-full max-w-lg items-center gap-0.5 rounded-full border border-white/15 bg-gradient-to-r from-[#0f172a]/95 via-[#1e3a5f]/95 to-[#0f2942]/95 p-1.5 text-slate-300 shadow-[0_18px_50px_rgba(2,6,23,0.42),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id || (t.id === 'more' && tab === 'buses');
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`${pillBase} ${
                    active
                      ? 'bg-gradient-to-r from-[#FDE68A] to-[#F59E0B] text-[#0f172a] shadow-[0_4px_14px_rgba(245,158,11,0.4)]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={active ? 2.5 : 2} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}
