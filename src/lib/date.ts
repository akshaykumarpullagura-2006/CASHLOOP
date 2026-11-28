/**
 * Date utilities standardized on Asia/Kolkata timezone and DD/MM/YYYY display.
 * All date math operates on pure YYYY-MM-DD calendar dates in UTC to avoid DST/offset drift.
 */

export const APP_TIMEZONE = 'Asia/Kolkata';

export function todayIST(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

export function parseISODate(dateStr: string): { year: number; month: number; day: number } {
  const clean = dateStr.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    throw new Error(`Invalid ISO date string: ${dateStr}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function toUTCDate(dateStr: string): Date {
  const { year, month, day } = parseISODate(dateStr);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`; // DD/MM/YYYY
}

export function formatDisplayDateTimeIST(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function diffDays(startDateStr: string, endDateStr: string): number {
  const start = toUTCDate(startDateStr);
  const end = toUTCDate(endDateStr);
  const msPerDay = 86_400_000;
  return Math.round((end.getTime() - start.getTime()) / msPerDay);
}

export function addDays(dateStr: string, days: number): string {
  const d = toUTCDate(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return formatISODate(d);
}

/**
 * Adds `months` to `anchorDateStr` while clamping to the last day of the target month.
 * Example: 2024-01-31 + 1 month -> 2024-02-29 (leap year), 2025-01-31 + 1 month -> 2025-02-28.
 */
export function addMonthsClamped(anchorDateStr: string, months: number, originalDay?: number): string {
  const { year, month, day } = parseISODate(anchorDateStr);
  const targetDay = originalDay ?? day;
  const totalMonths = year * 12 + (month - 1) + months;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth1Based = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(newYear, newMonth1Based);
  const clampedDay = Math.min(targetDay, maxDay);
  return `${newYear}-${String(newMonth1Based).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function compareDates(a: string, b: string): number {
  const da = a.slice(0, 10);
  const db = b.slice(0, 10);
  if (da < db) return -1;
  if (da > db) return 1;
  return 0;
}
