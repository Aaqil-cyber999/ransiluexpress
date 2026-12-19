export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAYS: Array<{ key: DayKey; short: string; long: string }> = [
  { key: 'mon', short: 'Mon', long: 'Monday' },
  { key: 'tue', short: 'Tue', long: 'Tuesday' },
  { key: 'wed', short: 'Wed', long: 'Wednesday' },
  { key: 'thu', short: 'Thu', long: 'Thursday' },
  { key: 'fri', short: 'Fri', long: 'Friday' },
  { key: 'sat', short: 'Sat', long: 'Saturday' },
  { key: 'sun', short: 'Sun', long: 'Sunday' },
];

export const ALL_DAYS: DayKey[] = WEEKDAYS.map((d) => d.key);

export function normalizeDays(days: string[] | null | undefined): DayKey[] {
  if (!days) return [...ALL_DAYS];
  const set = new Set(days.map((d) => d.toLowerCase()));
  return ALL_DAYS.filter((k) => set.has(k));
}

export function colomboDayKey(iso: string | Date = new Date()): DayKey {
  const short = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Colombo', weekday: 'short' })
    .format(typeof iso === 'string' ? new Date(iso) : iso)
    .toLowerCase();
  return (ALL_DAYS.find((k) => k === short) || 'mon') as DayKey;
}

export function dayLong(key: DayKey): string {
  return WEEKDAYS.find((d) => d.key === key)?.long || key;
}

export function daySummary(days: DayKey[]): string {
  if (days.length === 7) return 'Every day';
  if (days.length === 0) return 'Off all days';
  return WEEKDAYS.filter((d) => days.includes(d.key)).map((d) => d.short).join(', ');
}

export function toggleDay(days: DayKey[], key: DayKey): DayKey[] {
  return days.includes(key) ? days.filter((d) => d !== key) : ALL_DAYS.filter((d) => d === key || days.includes(d));
}
