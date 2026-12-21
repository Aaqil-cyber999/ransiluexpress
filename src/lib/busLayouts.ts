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
    label: 'Mitsubishi Rosa (32-Seat · 25 + 7 Jump)',
    description: 'Front: 25 & Driver · Rows 2–8: 1 left, J1–J7 jump, 2 right · Rear: 24–21',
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
  const seats: SeatLayoutItem[] = [
    // Row 1 (Front): Seat 25 (left) & Driver (right)
    { number: '25', row: 1, col: 1, side: 'left', type: 'window' },

    // Row 2: (door gap on left), J1, 2, 1
    { number: 'J1', row: 2, col: 2, side: 'aisle', type: 'jumping' },
    { number: '2', row: 2, col: 3, side: 'right', type: 'aisle' },
    { number: '1', row: 2, col: 4, side: 'right', type: 'window' },

    // Row 3: 5, J2, 4, 3
    { number: '5', row: 3, col: 1, side: 'left', type: 'window' },
    { number: 'J2', row: 3, col: 2, side: 'aisle', type: 'jumping' },
    { number: '4', row: 3, col: 3, side: 'right', type: 'aisle' },
    { number: '3', row: 3, col: 4, side: 'right', type: 'window' },

    // Row 4: 8, J3, 7, 6
    { number: '8', row: 4, col: 1, side: 'left', type: 'window' },
    { number: 'J3', row: 4, col: 2, side: 'aisle', type: 'jumping' },
    { number: '7', row: 4, col: 3, side: 'right', type: 'aisle' },
    { number: '6', row: 4, col: 4, side: 'right', type: 'window' },

    // Row 5: 11, J4, 10, 9
    { number: '11', row: 5, col: 1, side: 'left', type: 'window' },
    { number: 'J4', row: 5, col: 2, side: 'aisle', type: 'jumping' },
    { number: '10', row: 5, col: 3, side: 'right', type: 'aisle' },
    { number: '9', row: 5, col: 4, side: 'right', type: 'window' },

    // Row 6: 14, J5, 13, 12
    { number: '14', row: 6, col: 1, side: 'left', type: 'window' },
    { number: 'J5', row: 6, col: 2, side: 'aisle', type: 'jumping' },
    { number: '13', row: 6, col: 3, side: 'right', type: 'aisle' },
    { number: '12', row: 6, col: 4, side: 'right', type: 'window' },

    // Row 7: 17, J6, 16, 15
    { number: '17', row: 7, col: 1, side: 'left', type: 'window' },
    { number: 'J6', row: 7, col: 2, side: 'aisle', type: 'jumping' },
    { number: '16', row: 7, col: 3, side: 'right', type: 'aisle' },
    { number: '15', row: 7, col: 4, side: 'right', type: 'window' },

    // Row 8: 20, J7, 19, 18
    { number: '20', row: 8, col: 1, side: 'left', type: 'window' },
    { number: 'J7', row: 8, col: 2, side: 'aisle', type: 'jumping' },
    { number: '19', row: 8, col: 3, side: 'right', type: 'aisle' },
    { number: '18', row: 8, col: 4, side: 'right', type: 'window' },

    // Row 9 (Rear): 24, 23, 22, 21
    { number: '24', row: 9, col: 1, side: 'rear', type: 'window' },
    { number: '23', row: 9, col: 2, side: 'rear', type: 'middle' },
    { number: '22', row: 9, col: 3, side: 'rear', type: 'middle' },
    { number: '21', row: 9, col: 4, side: 'rear', type: 'window' },
  ];

  return {
    rows: 9,
    cols: 4,
    aisleCol: 2,
    driverSide: 'right',
    doorRow: 2,
    preset: 'rosa_35',
    seats,
  };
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
