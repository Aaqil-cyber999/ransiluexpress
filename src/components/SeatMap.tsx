import { Ban, Clock, Lock, UserCheck } from 'lucide-react';
import { GenderIcon } from './GenderIcon';
import type { BusLayoutConfig, PassengerInput, SeatLayoutItem, SeatMapItem } from '../types/booking';

interface SeatMapProps {
  layout: BusLayoutConfig;
  seatMap: SeatMapItem[];
  selectedSeats: PassengerInput[];
  onToggleSeat: (seatNumber: string) => void;
  disabled?: boolean;
}

export function SeatMap({ layout, seatMap, selectedSeats, onToggleSeat, disabled }: SeatMapProps) {
  const statusBySeat = new Map<string, SeatMapItem>();
  for (const item of seatMap) {
    statusBySeat.set(item.seat_number, item);
  }

  const selectedBySeat = new Map<string, PassengerInput>();
  for (const p of selectedSeats) {
    selectedBySeat.set(p.seat_number, p);
  }

  // Group seats by row
  const rowsMap = new Map<number, SeatLayoutItem[]>();
  let maxLeftCols = 1;
  let maxRightCols = 1;
  let hasJumpingSeats = false;
  for (const s of layout.seats) {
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

  const renderSeatButton = (seat: SeatLayoutItem, compact = false) => {
    const info = statusBySeat.get(seat.number);
    const mineSelected = selectedBySeat.get(seat.number);
    const isSelected = Boolean(mineSelected);
    const isJumping = seat.side === 'aisle' || seat.type === 'jumping';

    const dbStatus = info?.status || 'available';
    const isMineOnServer = Boolean(info?.is_mine);
    const isBlocked = dbStatus === 'blocked';
    const isConfirmed = dbStatus === 'confirmed';
    const isHeldByOther = dbStatus === 'held' && !isMineOnServer;

    const isClickable = !disabled && !isBlocked && !isConfirmed && !isHeldByOther;

    let styleClass = isJumping
      ? 'bg-amber-50/80 border-dashed border-amber-400 text-amber-900 hover:border-amber-600 hover:bg-amber-50'
      : 'bg-[#F5F5F5] border-[#D4D4D4] text-[#171717] hover:border-[#0F172A] hover:bg-white';
    let stateLabel = isJumping ? 'Available (Jumping Seat)' : 'Available';
    let badge: React.ReactNode = null;

    if (isBlocked) {
      styleClass = 'bg-[#E5E5E5] border-[#D4D4D4] text-[#A3A3A3] cursor-not-allowed';
      stateLabel = 'Blocked';
      badge = <Ban className="h-3 w-3 opacity-70" />;
    } else if (isConfirmed) {
      styleClass = 'bg-[#404040] border-[#404040] text-white cursor-not-allowed';
      stateLabel = info?.passenger_gender === 'female' ? 'Booked (F)' : info?.passenger_gender === 'male' ? 'Booked (M)' : 'Booked';
      badge = info?.passenger_gender ? (
        <GenderIcon
          gender={info.passenger_gender === 'female' ? 'female' : 'male'}
          className="h-3 w-3"
          strokeWidth={2.5}
        />
      ) : (
        <Lock className="h-3 w-3 opacity-80" />
      );
    } else if (isHeldByOther) {
      styleClass = 'bg-[#FCD34D] border-[#B45309] text-[#78350F] cursor-not-allowed';
      stateLabel = 'Temporarily Held';
      badge = <Clock className="h-3 w-3" />;
    } else if (isSelected) {
      if (mineSelected?.gender === 'female') {
        styleClass =
          'bg-[#FCE7F3] border-[#DB2777] text-[#9D174D] ring-2 ring-[#DB2777]/25 font-semibold';
        stateLabel = 'Selected Female';
        badge = <GenderIcon gender="female" className="h-3 w-3" strokeWidth={2.5} />;
      } else if (mineSelected?.gender === 'male') {
        styleClass =
          'bg-[#DBEAFE] border-[#2563EB] text-[#1E40AF] ring-2 ring-[#2563EB]/25 font-semibold';
        stateLabel = 'Selected Male';
        badge = <GenderIcon gender="male" className="h-3 w-3" strokeWidth={2.5} />;
      } else {
        styleClass = 'bg-[#4A6B82] border-[#3B586D] text-white ring-2 ring-[#4A6B82]/30 font-semibold';
        stateLabel = 'Selected (Assign gender)';
        badge = <UserCheck className="h-3 w-3" />;
      }
    }

    return (
      <button
        key={seat.number}
        type="button"
        disabled={!isClickable}
        onClick={() => isClickable && onToggleSeat(seat.number)}
        aria-label={`Seat ${seat.number}${isJumping ? ' (Jumping Seat)' : ''} — ${stateLabel}`}
        title={`Seat ${seat.number} (${isJumping ? 'jumping aisle seat' : seat.type}) — ${stateLabel}`}
        className={`relative flex flex-col items-center justify-center overflow-hidden border border-b-[3px] shadow-[0_2px_6px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.65)] transition-all duration-200 ease-out select-none ${
          compact
            ? 'h-9 w-9 rounded-t-lg rounded-b-md text-[10px]'
            : 'h-11 w-full min-w-[38px] sm:min-w-[42px] max-w-[56px] rounded-t-xl rounded-b-lg text-xs'
        } ${styleClass} ${
          isSelected ? 'animate-seat-pop' : ''
        } ${
          isClickable ? 'hover:-translate-y-0.5 hover:shadow-[0_5px_12px_rgba(15,23,42,0.16)] active:scale-90 cursor-pointer' : ''
        }`}
      >
        {/* Coach seat headrest contour */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-[2px] left-1/2 -translate-x-1/2 rounded-full bg-current opacity-15 ${
            compact ? 'h-[3px] w-4' : 'h-[4px] w-6'
          }`}
        />
        {/* Subtle side armrest accents (regular coach seats) */}
        {!compact && !isJumping && (
          <>
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-[2px] h-4 w-[2.5px] rounded-full bg-current opacity-15" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-[2px] h-4 w-[2.5px] rounded-full bg-current opacity-15" />
          </>
        )}
        <span className="relative z-10 mt-0.5 font-bold leading-none">{seat.number}</span>
        {badge && <span className="relative z-10 mt-0.5 flex items-center justify-center">{badge}</span>}
      </button>
    );
  };

  const doorBadge = (
    <div className="flex items-center gap-1.5 rounded-lg bg-[#F5F5F5] px-2.5 py-1 text-[11px] font-semibold text-[#525252]">
      <span>DOOR</span>
    </div>
  );

  const driverBadge = (
    <div
      className="flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#171717]"
      title="Driver Position"
    >
      <svg className="h-4 w-4 text-[#0F172A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="2" />
        <path d="M12 14v7M4.5 9.5l5.5 2M19.5 9.5l-5.5 2" />
      </svg>
      <span>Driver</span>
    </div>
  );

  const driverOnRight = (layout.driverSide || 'right') === 'right';

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-white/55 backdrop-blur-md border border-white/70 px-3.5 py-2.5 text-xs shadow-xs">
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#D4D4D4] bg-[#F5F5F5]" />
          <span className="text-[#525252]">Available</span>
        </div>
        {hasJumpingSeats && (
          <div className="flex items-center gap-1.5">
            <span className="h-4 w-4 rounded border border-dashed border-amber-400 bg-amber-50" />
            <span className="text-[#525252]">Jump Seat</span>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#3B586D] bg-[#4A6B82]" />
          <span className="text-[#525252]">Selected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="flex h-4 w-4 items-center justify-center rounded border border-[#2563EB] bg-[#DBEAFE] text-[#1E40AF]">
            <GenderIcon gender="male" className="h-3 w-3" strokeWidth={2.6} />
          </span>
          <span className="text-[#525252]">Male</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="flex h-4 w-4 items-center justify-center rounded border border-[#DB2777] bg-[#FCE7F3] text-[#9D174D]">
            <GenderIcon gender="female" className="h-3 w-3" strokeWidth={2.6} />
          </span>
          <span className="text-[#525252]">Female</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#B45309] bg-[#FCD34D]" />
          <span className="text-[#525252]">Temporarily Held</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#404040] bg-[#404040]" />
          <span className="text-[#525252]">Booked</span>
        </div>
      </div>

      {/* Realistic Coach Deck Chassis */}
      <div className="mx-auto w-full max-w-[380px] rounded-[2.25rem] border border-white/80 bg-gradient-to-b from-white/75 via-[#ecf0f1]/55 to-[#bdc3c7]/35 backdrop-blur-2xl px-3 py-4 sm:p-5 shadow-[0_18px_48px_rgba(44,62,80,0.16),inset_0_2px_0_rgba(255,255,255,0.95)]">
        {/* Curved Windshield Nose */}
        <div className="mx-auto mb-3 h-2 w-3/4 rounded-full bg-gradient-to-r from-transparent via-[#2c3e50]/25 to-transparent" />

        {layout.cols === 4 ? (
          <>
            {/* Exact 4-Column Rosa Layout (matches uploaded diagram) */}
            <div className="mb-3 text-center">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
                Front
              </span>
            </div>

            <div className="space-y-2.5">
              {rowNumbers.map((rowNum) => {
                const seatsInRow = rowsMap.get(rowNum) || [];
                const seatAtCol = (col: number) => seatsInRow.find((s) => s.col === col);
                const isRearBench = seatsInRow.some((s) => s.side === 'rear');

                return (
                  <div
                    key={rowNum}
                    className={`grid grid-cols-4 gap-2 justify-items-center items-center ${
                      isRearBench ? 'pt-2 border-t border-dashed border-[#E5E5E5]' : ''
                    }`}
                  >
                    {[1, 2, 3, 4].map((col) => {
                      const seat = seatAtCol(col);
                      if (seat) {
                        return renderSeatButton(seat);
                      }
                      // Row 1 Col 4: Driver badge next to front seat 25
                      if (rowNum === 1 && col === (driverOnRight ? 4 : 1)) {
                        return (
                          <div
                            key={`driver-${rowNum}-${col}`}
                            className="flex h-11 w-full min-w-[38px] sm:min-w-[42px] max-w-[56px] flex-col items-center justify-center rounded-xl border border-[#CBD5E1] bg-white/90 text-[10px] font-bold text-[#171717] shadow-xs"
                            title="Driver Position"
                          >
                            <svg className="h-4 w-4 text-[#0F172A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="12" cy="12" r="9" />
                              <circle cx="12" cy="12" r="2" />
                              <path d="M12 14v7M4.5 9.5l5.5 2M19.5 9.5l-5.5 2" />
                            </svg>
                            <span className="leading-none mt-0.5">Driver</span>
                          </div>
                        );
                      }
                      // Empty space (e.g. door entrance gap on row 2 col 1)
                      return <div key={`empty-${rowNum}-${col}`} className="h-11 w-full max-w-[56px]" aria-hidden="true" />;
                    })}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {/* Front Cockpit */}
            <div className="mb-4 flex items-center justify-between border-b border-dashed border-[#E5E5E5] pb-3">
              {driverOnRight ? doorBadge : driverBadge}
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
                Front
              </span>
              {driverOnRight ? driverBadge : doorBadge}
            </div>

            {/* Seat Rows */}
            <div className="space-y-2.5">
              {rowNumbers.map((rowNum) => {
                const seatsInRow = (rowsMap.get(rowNum) || []).sort((a, b) => a.col - b.col);
                const isRearBench = seatsInRow.some((s) => s.side === 'rear');

                if (isRearBench) {
                  return (
                    <div key={rowNum} className="pt-1.5 border-t border-dashed border-[#E5E5E5]">
                      <div
                        className="grid gap-1.5 justify-items-center"
                        style={{ gridTemplateColumns: `repeat(${Math.max(seatsInRow.length, 1)}, minmax(0, 1fr))` }}
                      >
                        {seatsInRow.map((seat) => renderSeatButton(seat))}
                      </div>
                    </div>
                  );
                }

                const leftSeats = seatsInRow.filter(
                  (s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col < layout.aisleCol
                );
                const jumpSeats = seatsInRow.filter((s) => s.side === 'aisle' || s.type === 'jumping');
                const rightSeats = seatsInRow.filter(
                  (s) => s.side !== 'aisle' && s.type !== 'jumping' && s.col > layout.aisleCol
                );

                const aisleWidthClass = hasJumpingSeats ? '44px' : '24px';

                return (
                  <div
                    key={rowNum}
                    className="grid items-center gap-1.5"
                    style={{
                      gridTemplateColumns: `${maxLeftCols === 1 ? '0.62fr' : '1fr'} ${aisleWidthClass} ${
                        maxRightCols === 1 ? '0.62fr' : '1fr'
                      }`,
                    }}
                  >
                    <div
                      className="grid gap-1.5 justify-items-center"
                      style={{ gridTemplateColumns: `repeat(${maxLeftCols}, minmax(0, 1fr))` }}
                    >
                      {leftSeats.map((seat) => renderSeatButton(seat))}
                    </div>
                    <div className="flex items-center justify-center">
                      {jumpSeats.length > 0 ? (
                        jumpSeats.map((seat) => renderSeatButton(seat, true))
                      ) : (
                        <span className="text-[10px] font-medium text-[#cbd5e1]">{rowNum}</span>
                      )}
                    </div>
                    <div
                      className="grid gap-1.5 justify-items-center"
                      style={{ gridTemplateColumns: `repeat(${maxRightCols}, minmax(0, 1fr))` }}
                    >
                      {rightSeats.map((seat) => renderSeatButton(seat))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="mt-4 border-t border-dashed border-[#E5E5E5] pt-2 text-center text-[10px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
          Rear of Bus
        </div>
      </div>
    </div>
  );
}
