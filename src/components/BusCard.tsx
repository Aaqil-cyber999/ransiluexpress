import { useState } from 'react';
import { ArrowRight, Clock, ShieldCheck, Users } from 'lucide-react';
import { formatColomboDate, formatColomboTime, formatDuration, formatLkr } from '../lib/format';
import type { TripSearchResult } from '../types/booking';

interface BusCardProps {
  trip: TripSearchResult;
  onSelect: (trip: TripSearchResult) => void;
}

export function BusCard({ trip, onSelect }: BusCardProps) {
  const soldOut = trip.available_seats <= 0;
  const lowSeats = trip.available_seats > 0 && trip.available_seats <= 6;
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
      className="relative overflow-hidden group animate-fade-in rounded-2xl bg-gradient-to-br from-white/38 via-[#ecf0f1]/22 to-[#bdc3c7]/14 backdrop-blur-2xl border border-white/80 border-l-4 border-l-[#2c3e50] p-4 sm:p-5 shadow-[0_12px_36px_rgba(44,62,80,0.12),inset_0_1.5px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:from-white/55 hover:to-[#ecf0f1]/35 hover:shadow-[0_16px_42px_rgba(44,62,80,0.18),inset_0_1.5px_0_rgba(255,255,255,1)]"
    >
      {/* Interactive Liquid Glass Spotlight following cursor/drag */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: glare.active ? 1 : 0,
          background: `radial-gradient(280px circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.45), rgba(236,240,241,0.14) 40%, transparent 72%)`,
        }}
      />
      <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        {/* Bus Thumbnail (from Supabase Storage or Hero fallback) */}
        <div className="hidden sm:block h-24 w-36 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F1F5F9]">
          <img
            src={trip.bus_image_url || '/images/hero-bus.jpg'}
            alt={`${trip.bus_name} (${trip.bus_type})`}
            loading="lazy"
            width={144}
            height={96}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Left: Operator & Route Timeline */}
        <div className="flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2c3e50] px-2.5 py-0.5 text-[11px] font-semibold text-[#ecf0f1]">
              <ShieldCheck className="h-3 w-3 text-[#bdc3c7]" />
              Ransilu Express
            </span>
            <span className="rounded-full border border-[#bdc3c7] bg-[#ecf0f1] px-2.5 py-0.5 text-[11px] font-semibold text-[#34495e]">
              {trip.bus_type}
            </span>
            <span className="text-xs font-medium text-[#737373]">{trip.bus_name}</span>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3 sm:max-w-lg">
            <div>
              <p className="text-lg sm:text-xl font-bold tracking-tight text-[#171717]">
                {formatColomboTime(trip.departure_time)}
              </p>
              <p className="text-sm font-medium text-[#525252]">{trip.origin}</p>
              <p className="text-xs text-[#737373]">{formatColomboDate(trip.departure_time)}</p>
            </div>

            <div className="flex flex-col items-center px-2">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#737373]">
                <Clock className="h-3 w-3" />
                {formatDuration(trip.estimated_duration_mins)}
              </span>
              <div className="my-1 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D4D4D4]" />
                <span className="h-px w-10 sm:w-16 bg-[#D4D4D4]" />
                <ArrowRight className="h-3.5 w-3.5 text-[#737373]" />
              </div>
              {trip.distance_km && (
                <span className="text-[11px] text-[#737373]">{trip.distance_km} km</span>
              )}
            </div>

            <div className="text-right">
              <p className="text-lg sm:text-xl font-bold tracking-tight text-[#171717]">
                {trip.arrival_time ? formatColomboTime(trip.arrival_time) : '—'}
              </p>
              <p className="text-sm font-medium text-[#525252]">{trip.destination}</p>
              <p className="text-xs text-[#737373]">
                {trip.arrival_time ? formatColomboDate(trip.arrival_time) : 'Scheduled'}
              </p>
            </div>
          </div>

          {trip.amenities && trip.amenities.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {trip.amenities.map((a) => (
                <span
                  key={a}
                  className="rounded-md bg-[#F5F5F5] px-2 py-0.5 text-[11px] font-medium text-[#525252]"
                >
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Right: Price, Availability & CTA */}
        <div className="flex flex-col gap-3 border-t border-[#bdc3c7]/60 pt-3 sm:flex-row sm:items-center sm:justify-between md:flex-col md:items-end md:border-t-0 md:border-l md:pl-6 md:pt-0">
          <div className="md:text-right">
            <p className="text-xs font-medium text-[#737373]">Per Seat</p>
            <p className="text-xl sm:text-2xl font-bold tracking-tight text-[#171717]">
              {formatLkr(trip.price_lkr)}
            </p>
            <div className="mt-1 flex items-center gap-1.5 md:justify-end">
              <Users className="h-3.5 w-3.5 text-[#737373]" />
              <span
                className={`text-xs font-semibold ${soldOut ? 'text-red-600' : lowSeats ? 'text-amber-700' : 'text-emerald-700'
                  }`}
              >
                {soldOut
                  ? 'Sold Out'
                  : `${trip.available_seats} of ${trip.total_seats} seats left`}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={soldOut}
            onClick={() => onSelect(trip)}
            className={`min-h-[44px] w-full sm:w-auto rounded-xl px-5 py-2.5 text-sm font-semibold transition-all ${soldOut
              ? 'cursor-not-allowed bg-[#bdc3c7]/50 text-[#34495e]'
              : 'bg-[#2c3e50] text-[#ecf0f1] shadow-xs hover:bg-[#34495e] active:scale-95'
              }`}
          >
            {soldOut ? 'Full' : 'Select Seats'}
          </button>
        </div>
      </div>
    </article>
  );
}
