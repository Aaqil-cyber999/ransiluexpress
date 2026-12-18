import { Ban, Clock, Lock, UserCheck } from 'lucide-react';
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
  for (const s of layout.seats) {
    const arr = rowsMap.get(s.row) || [];
    arr.push(s);
    rowsMap.set(s.row, arr);
  }
  const rowNumbers = Array.from(rowsMap.keys()).sort((a, b) => a - b);

  const renderSeatButton = (seat: SeatLayoutItem) => {
    const info = statusBySeat.get(seat.number);
    const mineSelected = selectedBySeat.get(seat.number);
    const isSelected = Boolean(mineSelected);

    const dbStatus = info?.status || 'available';
    const isMineOnServer = Boolean(info?.is_mine);
    const isBlocked = dbStatus === 'blocked';
    const isConfirmed = dbStatus === 'confirmed';
    const isHeldByOther = dbStatus === 'held' && !isMineOnServer;

    const isClickable = !disabled && !isBlocked && !isConfirmed && !isHeldByOther;

    let styleClass =
      'bg-[#F5F5F5] border-[#D4D4D4] text-[#171717] hover:border-[#0F172A] hover:bg-white';
    let stateLabel = 'Available';
    let badge: React.ReactNode = null;

    if (isBlocked) {
      styleClass = 'bg-[#E5E5E5] border-[#D4D4D4] text-[#A3A3A3] cursor-not-allowed';
      stateLabel = 'Blocked';
      badge = <Ban className="h-3 w-3 opacity-70" />;
    } else if (isConfirmed) {
      styleClass = 'bg-[#404040] border-[#404040] text-white cursor-not-allowed';
      stateLabel = info?.passenger_gender === 'female' ? 'Booked (F)' : info?.passenger_gender === 'male' ? 'Booked (M)' : 'Booked';
      badge = info?.passenger_gender ? (
        <span className="text-[10px] font-bold leading-none">
          {info.passenger_gender === 'female' ? '♀' : '♂'}
        </span>
      ) : (
        <Lock className="h-3 w-3 opacity-80" />
      );
    } else if (isHeldByOther) {
      styleClass = 'bg-[#FEF3C7] border-[#D97706] text-[#92400E] cursor-not-allowed';
      stateLabel = 'Temporarily Held';
      badge = <Clock className="h-3 w-3" />;
    } else if (isSelected) {
      if (mineSelected?.gender === 'female') {
        styleClass =
          'bg-[#FCE7F3] border-[#DB2777] text-[#9D174D] ring-2 ring-[#DB2777]/25 font-semibold';
        stateLabel = 'Selected Female';
        badge = <span className="text-[11px] font-bold leading-none">♀</span>;
      } else if (mineSelected?.gender === 'male') {
        styleClass =
          'bg-[#DBEAFE] border-[#2563EB] text-[#1E40AF] ring-2 ring-[#2563EB]/25 font-semibold';
        stateLabel = 'Selected Male';
        badge = <span className="text-[11px] font-bold leading-none">♂</span>;
      } else {
        styleClass = 'bg-[#2c3e50] border-[#2c3e50] text-[#ecf0f1] ring-2 ring-[#2c3e50]/25 font-semibold';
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
        aria-label={`Seat ${seat.number} — ${stateLabel}`}
        title={`Seat ${seat.number} (${seat.type}) — ${stateLabel}`}
        className={`relative flex h-11 w-full min-w-[38px] sm:min-w-[42px] max-w-[56px] flex-col items-center justify-center rounded-xl border text-xs transition-all duration-200 ease-out select-none ${styleClass} ${
          isSelected ? 'animate-seat-pop' : ''
        } ${
          isClickable ? 'hover:-translate-y-0.5 active:scale-90 cursor-pointer' : ''
        }`}
      >
        <span className="font-semibold leading-none">{seat.number}</span>
        {badge && <span className="mt-0.5 flex items-center justify-center">{badge}</span>}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-white/55 backdrop-blur-md border border-white/70 px-3.5 py-2.5 text-xs shadow-xs">
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#D4D4D4] bg-[#F5F5F5]" />
          <span className="text-[#525252]">Available</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#2c3e50] bg-[#2c3e50]" />
          <span className="text-[#525252]">Selected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="flex h-4 w-4 items-center justify-center rounded border border-[#2563EB] bg-[#DBEAFE] text-[10px] font-bold text-[#1E40AF]">
            ♂
          </span>
          <span className="text-[#525252]">Male</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="flex h-4 w-4 items-center justify-center rounded border border-[#DB2777] bg-[#FCE7F3] text-[10px] font-bold text-[#9D174D]">
            ♀
          </span>
          <span className="text-[#525252]">Female</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded border border-[#D97706] bg-[#FEF3C7]" />
          <span className="text-[#525252]">Held</span>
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
        {/* Front Cockpit */}
        <div className="mb-4 flex items-center justify-between border-b border-dashed border-[#E5E5E5] pb-3">
          <div className="flex items-center gap-1.5 rounded-lg bg-[#F5F5F5] px-2.5 py-1 text-[11px] font-semibold text-[#525252]">
            <span>DOOR</span>
          </div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
            Front
          </span>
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
        </div>

        {/* Seat Rows */}
        <div className="space-y-2.5">
          {rowNumbers.map((rowNum) => {
            const seatsInRow = (rowsMap.get(rowNum) || []).sort((a, b) => a.col - b.col);
            const isRearBench = seatsInRow.some((s) => s.side === 'rear');

            if (isRearBench) {
              return (
                <div key={rowNum} className="pt-1 border-t border-dashed border-[#E5E5E5]">
                  <div className="grid grid-cols-5 gap-1.5 justify-items-center">
                    {seatsInRow.map((seat) => renderSeatButton(seat))}
                  </div>
                </div>
              );
            }

            const leftSeats = seatsInRow.filter((s) => s.col < layout.aisleCol);
            const rightSeats = seatsInRow.filter((s) => s.col > layout.aisleCol);

            return (
              <div key={rowNum} className="grid grid-cols-[1fr_24px_1fr] items-center gap-1.5">
                <div className="grid grid-cols-2 gap-1.5 justify-items-center">
                  {leftSeats.map((seat) => renderSeatButton(seat))}
                </div>
                <div className="flex items-center justify-center text-[10px] font-medium text-[#D4D4D4]">
                  {rowNum}
                </div>
                <div className="grid grid-cols-2 gap-1.5 justify-items-center">
                  {rightSeats.map((seat) => renderSeatButton(seat))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 border-t border-dashed border-[#E5E5E5] pt-2 text-center text-[10px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
          Rear of Bus
        </div>
      </div>
    </div>
  );
}
