import { useState } from 'react';
import { ArrowRight, Clock, ListOrdered, ShieldCheck, Users } from 'lucide-react';
import { formatColomboDate, formatColomboTime, formatDuration, formatLkr } from '../lib/format';
import type { TripSearchResult } from '../types/booking';
import { WaitlistModal } from './WaitlistModal';
import { useLanguage } from '../context/LanguageContext';

interface BusCardProps {
  trip: TripSearchResult;
  onSelect: (trip: TripSearchResult) => void;
}

export function BusCard({ trip, onSelect }: BusCardProps) {
  const { t } = useLanguage();
  const soldOut = trip.available_seats <= 0;
  const lowSeats = trip.available_seats > 0 && trip.available_seats < 10;
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [glare, setGlare] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setGlare({ x, y, active: true });
  };

  return (
    <article
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setGlare((g) => ({ ...g, active: false }))}
      className="relative group animate-fade-in md:min-h-[144px] flex flex-col justify-center rounded-2xl bg-gradient-to-br from-white/42 via-[#ecf0f1]/26 to-[#bdc3c7]/16 backdrop-blur-2xl border border-white/80 border-l-4 border-l-[#2c3e50] p-4 sm:p-5 shadow-[0_12px_34px_rgba(44,62,80,0.12),inset_0_1.5px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_44px_rgba(44,62,80,0.18)]"
    >
      {/* Interactive Liquid Glass Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden transition-opacity duration-300"
        style={{
          opacity: glare.active ? 1 : 0,
          background: `radial-gradient(280px circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.45), rgba(236,240,241,0.14) 40%, transparent 72%)`,
        }}
      />

      <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        {/* Popped-Forward Layered Bus Thumbnail */}
        <div className="relative z-20 hidden md:block h-24 w-36 shrink-0 -ml-1 overflow-hidden rounded-xl border-2 border-white/90 bg-[#F1F5F9] shadow-[0_12px_28px_rgba(15,23,42,0.28)] transition-transform duration-200 group-hover:scale-105 group-hover:-translate-y-0.5">
          <img
            src={trip.bus_image_url || `${import.meta.env.BASE_URL}images/hero-bus.webp`}
            alt={`${trip.bus_name} (${trip.bus_type})`}
            loading="lazy"
            width={144}
            height={96}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Left: Operator & Route Timeline */}
        <div className="flex-1 space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2c3e50] px-2.5 py-0.5 text-[11px] font-semibold text-[#ecf0f1]">
              <ShieldCheck className="h-3 w-3 text-[#bdc3c7]" />
              Ransilu Express
            </span>
            <span className="rounded-full border border-[#bdc3c7] bg-[#ecf0f1] px-2.5 py-0.5 text-[11px] font-semibold text-[#34495e]">
              {trip.bus_type}
            </span>
            <span className="text-xs font-medium text-[#737373] truncate">{trip.bus_name}</span>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3 sm:max-w-lg">
            <div>
              <p className="text-lg sm:text-xl font-bold tracking-tight text-[#171717]">
                {formatColomboTime(trip.departure_time)}
              </p>
              <p className="text-sm font-medium text-[#525252] truncate">{trip.origin}</p>
              <p className="text-xs text-[#737373]">{formatColomboDate(trip.departure_time)}</p>
            </div>

            <div className="flex flex-col items-center px-2">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#737373]">
                <Clock className="h-3 w-3" />
                {formatDuration(trip.estimated_duration_mins)}
              </span>
              <div className="my-1 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#94A3B8]" />
                <span className="h-px w-6 min-[380px]:w-10 sm:w-16 bg-[#94A3B8]" />
                <ArrowRight className="h-3.5 w-3.5 text-[#525252]" />
              </div>
              {trip.distance_km && (
                <span className="text-[11px] text-[#737373]">{trip.distance_km} km</span>
              )}
            </div>

            <div className="text-right">
              <p className="text-lg sm:text-xl font-bold tracking-tight text-[#171717]">
                {trip.arrival_time ? formatColomboTime(trip.arrival_time) : '—'}
              </p>
              <p className="text-sm font-medium text-[#525252] truncate">{trip.destination}</p>
              <p className="text-xs text-[#737373]">
                {trip.arrival_time ? formatColomboDate(trip.arrival_time) : 'Scheduled'}
              </p>
            </div>
          </div>

          {trip.amenities && trip.amenities.length > 0 && (
            <div className="hidden sm:flex flex-nowrap overflow-hidden gap-1.5 pt-0.5">
              {trip.amenities.slice(0, 4).map((a) => (
                <span
                  key={a}
                  className="shrink-0 rounded-md bg-white/60 border border-white/70 px-2 py-0.5 text-[11px] font-medium text-[#34495e]"
                >
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Right: Price, Seats & CTA */}
        <div className="flex flex-row flex-wrap items-center justify-between gap-3 sm:gap-4 border-t border-[#bdc3c7]/60 pt-3 md:flex-col md:flex-nowrap md:items-end md:border-t-0 md:border-l md:pl-6 md:pt-0">
          <div className="md:text-right">
            <p className="text-xs font-medium text-[#737373]">{t('per_seat')}</p>
            <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#171717]">
              {formatLkr(trip.price_lkr)}
            </p>
            <div className="mt-1.5 flex items-center gap-1.5 md:justify-end">
              {soldOut ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-red-700 bg-red-600 px-4 py-1.5 text-sm sm:text-base font-extrabold uppercase tracking-wider text-white shadow-md ring-2 ring-red-200">
                  {t('sold_out')}
                </span>
              ) : lowSeats ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-amber-600 bg-amber-400 px-3.5 py-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-amber-950 shadow-sm ring-2 ring-amber-200">
                  <span className="h-2 w-2 rounded-full bg-amber-900 animate-pulse" />
                  {t('only_left_prefix')} {trip.available_seats} {t('left_suffix')}
                </span>
              ) : (
                <>
                  <Users className="h-3.5 w-3.5 text-[#737373]" />
                  <span className="text-xs font-semibold text-emerald-700">
                    {trip.available_seats} / {trip.total_seats} {t('seats_left_suffix')}
                  </span>
                </>
              )}
            </div>
          </div>

          {soldOut ? (
            <button
              type="button"
              onClick={() => setWaitlistOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 shadow-sm transition-all hover:bg-amber-100 active:scale-95"
            >
              <ListOrdered className="h-4 w-4" />
              <span>{t('join_waitlist')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelect(trip)}
              className="min-h-[44px] shrink-0 rounded-xl bg-[#2c3e50] px-5 py-2.5 text-sm font-bold text-[#ecf0f1] shadow-sm transition-all hover:bg-[#34495e] active:scale-95"
            >
              {t('select_seats')}
            </button>
          )}
        </div>
      </div>

      <WaitlistModal
        open={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        tripId={trip.trip_id}
        routeLabel={`${trip.origin} → ${trip.destination}`}
        departureTime={trip.departure_time}
      />
    </article>
  );
}
