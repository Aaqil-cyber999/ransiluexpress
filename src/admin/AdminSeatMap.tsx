import type { BusLayoutConfig, SeatLayoutItem } from '../types/booking';
import { Ban, Clock, Lock } from 'lucide-react';
import { GenderIcon } from '../components/GenderIcon';

export interface AdminSeatInfo {
  status: 'available' | 'blocked' | 'held' | 'confirmed';
  passenger_name?: string | null;
  passenger_gender?: string | null;
  booking_ref?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  booking_status?: string | null;
  expires_at?: string | null;
}

interface AdminSeatMapProps {
  layout: BusLayoutConfig;
  seats: Record<string, AdminSeatInfo>;
  selected?: string[];
  onSeatClick?: (seatNumber: string) => void;
  showLegend?: boolean;
}

export function AdminSeatMap({ layout, seats, selected = [], onSeatClick, showLegend = true }: AdminSeatMapProps) {
  const selectedSet = new Set(selected);

  const rowsMap = new Map<number, SeatLayoutItem[]>();
  let maxLeftCols = 1;
  let maxRightCols = 1;
  let hasJumpingSeats = false;
  for (const s of layout.seats || []) {
    const arr = rowsMap.get(s.row) || [];
    arr.push(s);
    rowsMap.set(s.row, arr);
    if (s.side === 'aisle' || s.type === 'jumping') hasJumpingSeats = true;
  }
  const rowNumbers = Array.from(rowsMap.keys()).sort((a, b) => a - b);
  for (const rowNum of rowNumbers) {
    const list = rowsMap.get(rowNum) || [];
    if (list.some((s) => s.side === 'rear')) continue;
    const lc = list.filter((s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col < layout.aisleCol).length;
    const rc = list.filter((s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col > layout.aisleCol).length;
    if (lc > maxLeftCols) maxLeftCols = lc;
    if (rc > maxRightCols) maxRightCols = rc;
  }

  const renderSeat = (seat: SeatLayoutItem, compact = false) => {
    const info = seats[seat.number] || { status: 'available' as const };
    const isSelected = selectedSet.has(seat.number);
    const isJumping = seat.side === 'aisle' || seat.type === 'jumping';
    const clickable = Boolean(onSeatClick);

    let cls = 'border-emerald-500 bg-emerald-50 text-emerald-800 hover:bg-emerald-100';
    let label = 'Available';
    let badge: React.ReactNode = null;

    if (info.status === 'blocked') {
      cls = 'border-slate-400 bg-slate-200 text-slate-600';
      label = 'Blocked';
      badge = <Ban className="h-3 w-3" />;
    } else if (info.status === 'held') {
      cls = 'border-amber-600 bg-amber-300 text-amber-950';
      label = 'Temporarily reserved';
      badge = <Clock className="h-3 w-3" />;
    } else if (info.status === 'confirmed') {
      if (info.passenger_gender === 'female') {
        cls = 'border-pink-500 bg-pink-100 text-pink-800';
        label = 'Booked (Female)';
        badge = <GenderIcon gender="female" className="h-3 w-3" strokeWidth={2.5} />;
      } else {
        cls =
          info.passenger_gender === 'male'
            ? 'border-blue-500 bg-blue-100 text-blue-800'
            : 'border-red-500 bg-red-100 text-red-800';
        label = info.passenger_gender === 'male' ? 'Booked (Male)' : 'Booked';
        badge = info.passenger_gender === 'male'
          ? <GenderIcon gender="male" className="h-3 w-3" strokeWidth={2.5} />
          : <Lock className="h-3 w-3" />;
      }
    }

    const details = info.status === 'confirmed' || info.status === 'held'
      ? `${info.passenger_name || info.customer_name || 'Passenger'}${info.booking_ref ? ` · ${info.booking_ref}` : ''}`
      : label;

    return (
      <button
        key={seat.number}
        type="button"
        disabled={!clickable}
        onClick={() => onSeatClick?.(seat.number)}
        title={`Seat ${seat.number} — ${details}`}
        aria-label={`Seat ${seat.number}: ${details}`}
        className={`relative flex flex-col items-center justify-center border transition-all duration-150 select-none ${
          compact ? 'h-9 w-9 rounded-lg text-[10px]' : 'h-11 w-full min-w-[34px] max-w-[56px] rounded-xl text-xs'
        } ${isJumping ? 'border-dashed' : ''} ${cls} ${
          isSelected ? 'ring-2 ring-blue-600 ring-offset-1 font-bold scale-[1.04]' : ''
        } ${clickable ? 'cursor-pointer hover:-translate-y-0.5 active:scale-90' : 'cursor-default'}`}
      >
        <span className="font-bold leading-none">{seat.number}</span>
        {badge && <span className="mt-0.5 flex items-center justify-center">{badge}</span>}
        {isSelected && (
          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white">
            ✓
          </span>
        )}
      </button>
    );
  };

  const driverOnRight = (layout.driverSide || 'right') === 'right';

  return (
    <div className="space-y-3">
      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
          <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-emerald-500 bg-emerald-50" /> Available</span>
          <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-blue-500 bg-blue-100" /> Booked (Male)</span>
          <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-pink-500 bg-pink-100" /> Booked (Female)</span>
          <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-amber-600 bg-amber-300" /> Temporarily reserved</span>
          <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-slate-400 bg-slate-200" /> Blocked</span>
        </div>
      )}

      <div className="mx-auto w-full max-w-[400px] rounded-[2rem] border border-[#BFDBF7] bg-gradient-to-b from-white to-[#E1E5F2]/70 px-3 py-4 shadow-inner sm:p-5">
        {layout.cols === 4 ? (
          <>
            <div className="mb-3 text-center text-[10px] font-semibold uppercase tracking-widest text-[#1F7A8C]">
              Front
            </div>
            <div className="space-y-2">
              {rowNumbers.map((rowNum) => {
                const seatsInRow = rowsMap.get(rowNum) || [];
                const seatAtCol = (col: number) => seatsInRow.find((s) => s.col === col);
                const isRearBench = seatsInRow.some((s) => s.side === 'rear');
                return (
                  <div
                    key={rowNum}
                    className={`grid grid-cols-4 items-center justify-items-center gap-2 ${
                      isRearBench ? 'border-t border-dashed border-[#BFDBF7] pt-2' : ''
                    }`}
                  >
                    {[1, 2, 3, 4].map((col) => {
                      const seat = seatAtCol(col);
                      if (seat) return renderSeat(seat);
                      if (rowNum === 1 && col === (driverOnRight ? 4 : 1)) {
                        return (
                          <div
                            key={`driver-${rowNum}-${col}`}
                            className="flex h-11 w-full max-w-[56px] flex-col items-center justify-center rounded-xl border border-[#BFDBF7] bg-white text-[10px] font-bold text-[#022B3A]"
                          >
                            <span>Driver</span>
                          </div>
                        );
                      }
                      return <div key={`empty-${rowNum}-${col}`} className="h-11 w-full max-w-[56px]" aria-hidden="true" />;
                    })}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between border-b border-dashed border-slate-300 pb-2.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              <span>{driverOnRight ? 'Door' : 'Driver'}</span>
              <span>Front</span>
              <span>{driverOnRight ? 'Driver' : 'Door'}</span>
            </div>

            <div className="space-y-2">
              {rowNumbers.map((rowNum) => {
                const seatsInRow = (rowsMap.get(rowNum) || []).sort((a, b) => a.col - b.col);
                if (seatsInRow.some((s) => s.side === 'rear')) {
                  return (
                    <div key={rowNum} className="border-t border-dashed border-slate-300 pt-2">
                      <div className="grid items-center justify-items-center gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(seatsInRow.length, 1)}, minmax(0, 1fr))` }}>
                        {seatsInRow.map((s) => renderSeat(s))}
                      </div>
                    </div>
                  );
                }
                const leftSeats = seatsInRow.filter((s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col < layout.aisleCol);
                const jumpSeats = seatsInRow.filter((s) => s.side === 'aisle' || s.type === 'jumping');
                const rightSeats = seatsInRow.filter((s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col > layout.aisleCol);
                const aisleWidth = hasJumpingSeats ? '44px' : '24px';

                return (
                  <div
                    key={rowNum}
                    className="grid items-center gap-1.5"
                    style={{ gridTemplateColumns: `${maxLeftCols === 1 ? '0.62fr' : '1fr'} ${aisleWidth} ${maxRightCols === 1 ? '0.62fr' : '1fr'}` }}
                  >
                    <div className="grid items-center justify-items-center gap-1.5" style={{ gridTemplateColumns: `repeat(${maxLeftCols}, minmax(0, 1fr))` }}>
                      {leftSeats.map((s) => renderSeat(s))}
                    </div>
                    <div className="flex items-center justify-center">
                      {jumpSeats.length > 0 ? jumpSeats.map((s) => renderSeat(s, true)) : <span className="text-[10px] font-medium text-slate-400">{rowNum}</span>}
                    </div>
                    <div className="grid items-center justify-items-center gap-1.5" style={{ gridTemplateColumns: `repeat(${maxRightCols}, minmax(0, 1fr))` }}>
                      {rightSeats.map((s) => renderSeat(s))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <div className="mt-4 border-t border-dashed border-[#BFDBF7] pt-2 text-center text-[10px] font-semibold uppercase tracking-widest text-[#1F7A8C]">
          Rear of Bus
        </div>
      </div>
    </div>
  );
}
