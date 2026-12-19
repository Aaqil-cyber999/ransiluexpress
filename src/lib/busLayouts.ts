import type { BusLayoutConfig, SeatLayoutItem } from '../types/booking';

export type BusLayoutPresetId = 'standard_45' | 'large_49' | 'rosa_35' | 'short_25' | 'custom';

export interface CustomLayoutOptions {
  leftSeatsPerRow: 1 | 2;
  rightSeatsPerRow: 1 | 2;
  leftRows: number;
  rightRows: number;
  jumpingSeats: number;
  rearSeats: number;
  driverSide: 'right' | 'left';
}

export const BUS_LAYOUT_PRESETS: Array<{
  id: BusLayoutPresetId;
  label: string;
  description: string;
}> = [
  {
    id: 'standard_45',
    label: 'Standard 45-Seat Coach',
    description: '2×2 across 10 rows + 5 rear bench seats',
  },
  {
    id: 'large_49',
    label: 'Large 49-Seat Coach',
    description: '2×2 across 11 rows + 5 rear bench seats',
  },
  {
    id: 'rosa_35',
    label: 'Mitsubishi Rosa (35-Seat)',
    description: '1 left (9 rows) + 2 right (9 rows) + 3 middle jumping seats + 5 rear bench',
  },
  {
    id: 'short_25',
    label: 'Short Body (25-Seat + 6 Jumper)',
    description: 'Front-left single + 2 right (6 rows) + 2 left (4 rows) + 6 middle jumping seats + 4 rear bench',
  },
  {
    id: 'custom',
    label: 'Custom Bus Layout',
    description: 'Configure left/right seats, rows, middle jumping seats, and rear row',
  },
];

export const DEFAULT_ROSA_OPTIONS: CustomLayoutOptions = {
  leftSeatsPerRow: 1,
  rightSeatsPerRow: 2,
  leftRows: 9,
  rightRows: 9,
  jumpingSeats: 3,
  rearSeats: 5,
  driverSide: 'right',
};

export const DEFAULT_SHORT_25_OPTIONS: CustomLayoutOptions = {
  leftSeatsPerRow: 2,
  rightSeatsPerRow: 2,
  leftRows: 5,
  rightRows: 6,
  jumpingSeats: 6,
  rearSeats: 4,
  driverSide: 'right',
};

export function buildStandardBusLayout(seatCount: 45 | 49): BusLayoutConfig {
  const regularRows = seatCount === 45 ? 10 : 11;
  const seats: SeatLayoutItem[] = [];
  let num = 1;

  for (let r = 1; r <= regularRows; r++) {
    seats.push({ number: String(num++), row: r, col: 1, side: 'left', type: 'window' });
    seats.push({ number: String(num++), row: r, col: 2, side: 'left', type: 'aisle' });
    seats.push({ number: String(num++), row: r, col: 4, side: 'right', type: 'aisle' });
    seats.push({ number: String(num++), row: r, col: 5, side: 'right', type: 'window' });
  }

  for (let c = 1; c <= 5; c++) {
    seats.push({
      number: String(num++),
      row: regularRows + 1,
      col: c,
      side: 'rear',
      type: c === 1 || c === 5 ? 'window' : 'middle',
    });
  }

  return {
    rows: regularRows + 1,
    cols: 5,
    aisleCol: 3,
    driverSide: 'right',
    doorRow: 1,
    preset: seatCount === 45 ? 'standard_45' : 'large_49',
    seats,
  };
}

export function buildCustomBusLayout(opts: CustomLayoutOptions, preset: BusLayoutPresetId = 'custom'): BusLayoutConfig {
  const seats: SeatLayoutItem[] = [];
  const leftRows = Math.max(0, Math.min(15, Math.round(opts.leftRows)));
  const rightRows = Math.max(0, Math.min(15, Math.round(opts.rightRows)));
  const regularRows = Math.max(leftRows, rightRows, 1);
  const jumpingCount = Math.max(0, Math.min(regularRows, Math.round(opts.jumpingSeats)));
  const rearCount = Math.max(0, Math.min(6, Math.round(opts.rearSeats)));

  let num = 1;
  for (let r = 1; r <= regularRows; r++) {
    if (r <= leftRows) {
      if (opts.leftSeatsPerRow === 1) {
        seats.push({ number: String(num++), row: r, col: 1, side: 'left', type: 'window' });
      } else {
        seats.push({ number: String(num++), row: r, col: 1, side: 'left', type: 'window' });
        seats.push({ number: String(num++), row: r, col: 2, side: 'left', type: 'aisle' });
      }
    }
    if (r <= rightRows) {
      if (opts.rightSeatsPerRow === 1) {
        seats.push({ number: String(num++), row: r, col: 5, side: 'right', type: 'window' });
      } else {
        seats.push({ number: String(num++), row: r, col: 4, side: 'right', type: 'aisle' });
        seats.push({ number: String(num++), row: r, col: 5, side: 'right', type: 'window' });
      }
    }
  }

  // Spread small folding jumping seats evenly along the middle aisle
  if (jumpingCount > 0) {
    const startRow = Math.max(1, Math.floor((regularRows - jumpingCount) / 2) + 1);
    for (let i = 0; i < jumpingCount; i++) {
      const targetRow = Math.min(regularRows, startRow + i);
      seats.push({
        number: `J${i + 1}`,
        row: targetRow,
        col: 3,
        side: 'aisle',
        type: 'jumping',
      });
    }
  }

  // Rear bench row
  if (rearCount > 0) {
    const rearRow = regularRows + 1;
    for (let c = 1; c <= rearCount; c++) {
      seats.push({
        number: String(num++),
        row: rearRow,
        col: c,
        side: 'rear',
        type: c === 1 || c === rearCount ? 'window' : 'middle',
      });
    }
  }

  return {
    rows: rearCount > 0 ? regularRows + 1 : regularRows,
    cols: 5,
    aisleCol: 3,
    driverSide: opts.driverSide,
    doorRow: 1,
    preset,
    seats,
  };
}

export function buildRosa35Layout(): BusLayoutConfig {
  return buildCustomBusLayout(DEFAULT_ROSA_OPTIONS, 'rosa_35');
}

export function buildShort25Layout(): BusLayoutConfig {
  const regularRows = 6;
  const rearCount = 4;
  const seats: SeatLayoutItem[] = [];
  let num = 1;

  for (let r = 1; r <= regularRows; r++) {
    // Left: single window seat on the front row, pairs on rows 2-5, none on row 6 (rear corner)
    if (r <= 5) {
      seats.push({ number: String(num++), row: r, col: 1, side: 'left', type: 'window' });
      if (r >= 2) {
        seats.push({ number: String(num++), row: r, col: 2, side: 'left', type: 'aisle' });
      }
    }
    // Right (driver side): pairs on all 6 rows
    seats.push({ number: String(num++), row: r, col: 4, side: 'right', type: 'aisle' });
    seats.push({ number: String(num++), row: r, col: 5, side: 'right', type: 'window' });
  }

  for (let i = 0; i < regularRows; i++) {
    seats.push({
      number: `J${i + 1}`,
      row: i + 1,
      col: 3,
      side: 'aisle',
      type: 'jumping',
    });
  }

  const rearRow = regularRows + 1;
  for (let c = 1; c <= rearCount; c++) {
    seats.push({
      number: String(num++),
      row: rearRow,
      col: c,
      side: 'rear',
      type: c === 1 || c === rearCount ? 'window' : 'middle',
    });
  }

  return {
    rows: rearRow,
    cols: 5,
    aisleCol: 3,
    driverSide: 'right',
    doorRow: 1,
    preset: 'short_25',
    seats,
  };
}

export function inferLayoutOptions(layout?: BusLayoutConfig | null): {
  preset: BusLayoutPresetId;
  options: CustomLayoutOptions;
} {
  if (!layout || !Array.isArray(layout.seats) || layout.seats.length === 0) {
    return { preset: 'standard_45', options: DEFAULT_ROSA_OPTIONS };
  }
  if (layout.preset === 'rosa_35') {
    return { preset: 'rosa_35', options: DEFAULT_ROSA_OPTIONS };
  }
  if (layout.preset === 'short_25') {
    return { preset: 'short_25', options: DEFAULT_SHORT_25_OPTIONS };
  }
  if (layout.preset === 'standard_45') {
    return {
      preset: 'standard_45',
      options: {
        leftSeatsPerRow: 2,
        rightSeatsPerRow: 2,
        leftRows: 10,
        rightRows: 10,
        jumpingSeats: 0,
        rearSeats: 5,
        driverSide: layout.driverSide || 'right',
      },
    };
  }
  if (layout.preset === 'large_49') {
    return {
      preset: 'large_49',
      options: {
        leftSeatsPerRow: 2,
        rightSeatsPerRow: 2,
        leftRows: 11,
        rightRows: 11,
        jumpingSeats: 0,
        rearSeats: 5,
        driverSide: layout.driverSide || 'right',
      },
    };
  }

  const leftSeats = layout.seats.filter((s) => s.side === 'left' || (s.side !== 'rear' && s.side !== 'aisle' && s.col < layout.aisleCol));
  const rightSeats = layout.seats.filter((s) => s.side === 'right' || (s.side !== 'rear' && s.side !== 'aisle' && s.col > layout.aisleCol));
  const jumpingSeats = layout.seats.filter((s) => s.side === 'aisle' || s.type === 'jumping');
  const rearSeats = layout.seats.filter((s) => s.side === 'rear');

  const leftRowsSet = new Set(leftSeats.map((s) => s.row));
  const rightRowsSet = new Set(rightSeats.map((s) => s.row));
  const maxLeftPerRow = leftRowsSet.size ? Math.max(...Array.from(leftRowsSet).map((r) => leftSeats.filter((s) => s.row === r).length)) : 1;
  const maxRightPerRow = rightRowsSet.size ? Math.max(...Array.from(rightRowsSet).map((r) => rightSeats.filter((s) => s.row === r).length)) : 2;

  return {
    preset: layout.preset || 'custom',
    options: {
      leftSeatsPerRow: maxLeftPerRow >= 2 ? 2 : 1,
      rightSeatsPerRow: maxRightPerRow >= 2 ? 2 : 1,
      leftRows: leftRowsSet.size || 9,
      rightRows: rightRowsSet.size || 9,
      jumpingSeats: jumpingSeats.length,
      rearSeats: rearSeats.length,
      driverSide: layout.driverSide || 'right',
    },
  };
}
