import { downloadCsv, escapeHtml, formatDateTime, printHtml } from '../admin/adminUtils';
import { formatLkr } from '../lib/format';

export interface ConductorRow {
  seat: string;
  passenger: string;
  phone: string;
  ref: string;
  payment: string;
}

export interface ConductorTripSheet {
  route: string;
  departureTime: string;
  bus: string;
  rows: ConductorRow[];
}

export interface OwnerPdfBookingRow {
  ref: string;
  route: string;
  departure: string;
  passenger: string;
  phone: string;
  seats: string;
  amountLkr: number;
  status: string;
  paid: boolean;
}

function fileStamp(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function exportConductorCsv(sheet: ConductorTripSheet): void {
  const header = ['Route', 'Departure', 'Bus', 'Seat', 'Passenger', 'Phone', 'Booking ref', 'Payment'];
  const rows = sheet.rows.map((r) => [
    sheet.route,
    formatDateTime(sheet.departureTime),
    sheet.bus,
    r.seat,
    r.passenger,
    r.phone,
    r.ref,
    r.payment,
  ]);
  const slug =
    sheet.route.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'route';
  downloadCsv(`conductor-${slug}-${fileStamp(sheet.departureTime)}.csv`, [header, ...rows]);
}

export function printConductorSheet(sheet: ConductorTripSheet): void {
  const paidCount = sheet.rows.filter((r) => r.payment.toLowerCase() === 'paid').length;
  const unpaidCount = sheet.rows.length - paidCount;

  const rowsHtml = sheet.rows
    .map((r, idx) => {
      const isPaid = r.payment.toLowerCase() === 'paid';
      return `<tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}">
        <td style="font-weight:800;color:#0f172a;padding:9px 10px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.seat)}</td>
        <td style="font-weight:600;color:#1e293b;padding:9px 10px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.passenger)}</td>
        <td style="color:#475569;padding:9px 10px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.phone)}</td>
        <td style="font-family:monospace;color:#334155;padding:9px 10px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.ref)}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0">
          <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${
            isPaid ? '#dcfce7' : '#fef3c7'
          };color:${isPaid ? '#166534' : '#92400e'}">${escapeHtml(r.payment)}</span>
        </td>
      </tr>`;
    })
    .join('');

  const html = `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:780px;margin:0 auto;border:1px solid #cbd5e1;border-radius:14px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#022B3A,#1F7A8C);color:#fff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:11px;letter-spacing:2px;font-weight:800;color:#BFDBF7;text-transform:uppercase;">Ransilu Express</div>
        <div style="font-size:20px;font-weight:800;margin-top:2px;">Conductor Passenger Manifest</div>
        <div style="font-size:12px;color:#cbd5e1;margin-top:3px;">Bus: ${escapeHtml(sheet.bus)}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:16px;font-weight:800;color:#fff;">${escapeHtml(sheet.route)}</div>
        <div style="font-size:12px;color:#e2e8f0;margin-top:3px;">${escapeHtml(formatDateTime(sheet.departureTime))}</div>
      </div>
    </div>

    <div style="display:flex;gap:12px;padding:14px 22px;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">
      <div style="flex:1;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Total Seats</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;">${sheet.rows.length}</div>
      </div>
      <div style="flex:1;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#047857;text-transform:uppercase;">Paid</div>
        <div style="font-size:18px;font-weight:800;color:#065f46;">${paidCount}</div>
      </div>
      <div style="flex:1;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#b45309;text-transform:uppercase;">Unpaid</div>
        <div style="font-size:18px;font-weight:800;color:#92400e;">${unpaidCount}</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
      <thead>
        <tr style="background:#f8fafc;text-align:left;color:#475569;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">
          <th style="padding:10px;border-bottom:2px solid #cbd5e1;">Seat</th>
          <th style="padding:10px;border-bottom:2px solid #cbd5e1;">Passenger</th>
          <th style="padding:10px;border-bottom:2px solid #cbd5e1;">Phone</th>
          <th style="padding:10px;border-bottom:2px solid #cbd5e1;">Booking Ref</th>
          <th style="padding:10px;border-bottom:2px solid #cbd5e1;">Payment</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="5" style="padding:20px;text-align:center;color:#64748b;">No passengers booked yet.</td></tr>'}</tbody>
    </table>

    <div style="padding:14px 22px;display:flex;justify-content:space-between;align-items:center;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
      <span>Driver / Conductor Signature: ______________________</span>
      <span>Generated ${escapeHtml(formatDateTime(new Date().toISOString()))}</span>
    </div>
  </div>`;
  printHtml(`Conductor PDF — ${sheet.route}`, html);
}

/**
 * One-tap Owner Bookings PDF export — prints cleanly or "Save as PDF".
 */
export function exportOwnerBookingsPdf(
  title: string,
  subtitle: string,
  rows: OwnerPdfBookingRow[]
): void {
  const BOOKING_CHARGE_LKR = 50;
  const totalAmount = rows.reduce((sum, r) => sum + (Number(r.amountLkr) || 0), 0);
  const totalBookingCharge = rows.length * BOOKING_CHARGE_LKR;
  const paidRows = rows.filter((r) => r.paid);
  const paidAmount = paidRows.reduce((sum, r) => sum + (Number(r.amountLkr) || 0), 0);
  const unpaidAmount = totalAmount - paidAmount;

  const bodyHtml = rows
    .map(
      (r, idx) => `<tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}">
        <td style="font-family:monospace;font-weight:700;color:#0f172a;padding:8px 9px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.ref)}</td>
        <td style="font-weight:600;color:#1e293b;padding:8px 9px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.route)}</td>
        <td style="color:#475569;padding:8px 9px;border-bottom:1px solid #e2e8f0;white-space:nowrap">${escapeHtml(r.departure)}</td>
        <td style="color:#1e293b;padding:8px 9px;border-bottom:1px solid #e2e8f0">
          <div style="font-weight:600">${escapeHtml(r.passenger)}</div>
          <div style="font-size:10.5px;color:#64748b">${escapeHtml(r.phone)}</div>
        </td>
        <td style="font-weight:700;color:#0f172a;padding:8px 9px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.seats || '—')}</td>
        <td style="font-weight:700;color:#1F7A8C;padding:8px 9px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${escapeHtml(formatLkr(BOOKING_CHARGE_LKR))}</td>
        <td style="font-weight:700;color:#0f172a;padding:8px 9px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${escapeHtml(formatLkr(r.amountLkr))}</td>
        <td style="padding:8px 9px;border-bottom:1px solid #e2e8f0;text-align:center">
          <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;background:${
            r.paid ? '#dcfce7' : '#E1E5F2'
          };color:${r.paid ? '#166534' : '#022B3A'}">${r.paid ? 'Card Paid' : 'Pending'}</span>
        </td>
      </tr>`
    )
    .join('');

  const html = `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:860px;margin:0 auto;border:1px solid #cbd5e1;border-radius:14px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#022B3A,#1F7A8C);color:#fff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:11px;letter-spacing:2px;font-weight:800;color:#BFDBF7;text-transform:uppercase;">Ransilu Express · Owner Report</div>
        <div style="font-size:21px;font-weight:800;margin-top:2px;">${escapeHtml(title)}</div>
        <div style="font-size:12px;color:#cbd5e1;margin-top:3px;">${escapeHtml(subtitle)}</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#e2e8f0;">
        <div>Generated</div>
        <div style="font-weight:700;font-size:12px;margin-top:2px;">${escapeHtml(formatDateTime(new Date().toISOString()))}</div>
      </div>
    </div>

    <div style="display:flex;gap:10px;padding:14px 22px;background:#f1f5f9;border-bottom:1px solid #e2e8f0;">
      <div style="flex:1;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Bookings</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;">${rows.length}</div>
      </div>
      <div style="flex:1;background:#E1E5F2;border:1px solid #BFDBF7;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#1F7A8C;text-transform:uppercase;">Booking Charge</div>
        <div style="font-size:16px;font-weight:800;color:#022B3A;">${escapeHtml(formatLkr(totalBookingCharge))}</div>
      </div>
      <div style="flex:1;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#047857;text-transform:uppercase;">Card Received</div>
        <div style="font-size:16px;font-weight:800;color:#065f46;">${escapeHtml(formatLkr(paidAmount))}</div>
      </div>
      <div style="flex:1;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#b45309;text-transform:uppercase;">Unpaid Total</div>
        <div style="font-size:16px;font-weight:800;color:#92400e;">${escapeHtml(formatLkr(unpaidAmount))}</div>
      </div>
      <div style="flex:1;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:8px 12px;">
        <div style="font-size:10px;font-weight:700;color:#1d4ed8;text-transform:uppercase;">Grand Total</div>
        <div style="font-size:16px;font-weight:800;color:#1e3a8a;">${escapeHtml(formatLkr(totalAmount))}</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
      <thead>
        <tr style="background:#f8fafc;text-align:left;color:#475569;font-size:10.5px;text-transform:uppercase;letter-spacing:0.4px;">
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;">Ref</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;">Route</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;">Departure</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;">Passenger</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;">Seats</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;text-align:right;">Charge (50)</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;text-align:right;">Amount</th>
          <th style="padding:9px;border-bottom:2px solid #cbd5e1;text-align:center;">Status</th>
        </tr>
      </thead>
      <tbody>${bodyHtml || '<tr><td colspan="8" style="padding:24px;text-align:center;color:#64748b;">No active bookings found.</td></tr>'}</tbody>
    </table>

    <div style="padding:12px 22px;display:flex;justify-content:space-between;align-items:center;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
      <span>Ransilu Express · Intercity Coach Line</span>
      <span>Tip: Choose "Save as PDF" in the print dialog</span>
    </div>
  </div>`;
  printHtml(`Ransilu Express — ${title}`, html);
}
