import { downloadCsv, escapeHtml, formatDateTime, printHtml } from '../admin/adminUtils';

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

function fileStamp(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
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
  const slug = sheet.route.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'route';
  downloadCsv(`conductor-${slug}-${fileStamp(sheet.departureTime)}.csv`, [header, ...rows]);
}

export function printConductorSheet(sheet: ConductorTripSheet): void {
  const rowsHtml = sheet.rows
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.seat)}</td><td>${escapeHtml(r.passenger)}</td><td>${escapeHtml(r.phone)}</td><td>${escapeHtml(
          r.ref
        )}</td><td>${escapeHtml(r.payment)}</td></tr>`
    )
    .join('');
  const unpaid = sheet.rows.filter((r) => r.payment === 'Unpaid').length;
  const html = `<div class="ticket">
    <div class="ticket-head">
      <div>
        <div class="brand">RANSILU EXPRESS</div>
        <div class="muted">Conductor booking sheet</div>
      </div>
      <div style="text-align:right">
        <div class="ref">${escapeHtml(sheet.route)}</div>
        <div class="muted">${escapeHtml(formatDateTime(sheet.departureTime))}</div>
      </div>
    </div>
    <div class="muted" style="margin-top:10px">Bus: ${escapeHtml(sheet.bus)} · ${sheet.rows.length} seat(s) · ${unpaid} unpaid</div>
    <table>
      <thead><tr><th>Seat</th><th>Passenger</th><th>Phone</th><th>Ref</th><th>Payment</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="5">No passengers</td></tr>'}</tbody>
    </table>
    <div class="footer">Generated ${escapeHtml(formatDateTime(new Date().toISOString()))}</div>
  </div>`;
  printHtml(`Conductor sheet — ${sheet.route}`, html);
}
