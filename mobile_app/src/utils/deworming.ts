import type { Deworming } from '../services/PetDatabaseService';

function calendarDay(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  return y > 0 && calendarDay(y, m, d).toISOString().slice(0, 10) === value;
}

export function addMonths(value: string, months: number): string {
  if (!isValidDate(value) || !Number.isInteger(months)) return '';
  const [y, m, d] = value.split('-').map(Number);
  const end = calendarDay(y, m + months + 1, 0);
  end.setUTCDate(Math.min(d, end.getUTCDate()));
  return end.toISOString().slice(0, 10);
}

export function todayStr(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

export function daysUntil(value: string): number {
  const ordinal = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return calendarDay(y, m, d).getTime() / 86400000;
  };
  return ordinal(value) - ordinal(todayStr());
}

export function reminderTime(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d, 9);
}

export function covers(newer: Deworming, older: Deworming): boolean {
  return newer.id !== older.id && newer.deworm_date >= older.deworm_date &&
    (newer.deworm_type === 'both' || newer.deworm_type === older.deworm_type);
}

export function supersedes(newer: Deworming, older: Deworming): boolean {
  return covers(newer, older) && (newer.deworm_date > older.deworm_date || newer.created_at > older.created_at);
}

export function activeDueRecords(list: Deworming[]) {
  return list.filter((row): row is Deworming & { next_due_date: string } =>
    !!row.next_due_date && !list.some(other => supersedes(other, row)));
}

export function* cycleDates(anchor: string, step: number, first: number, from: string) {
  if (!isValidDate(anchor) || !Number.isInteger(step) || step < 1) return;
  const monthIndex = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
  const elapsed = monthIndex(from) - monthIndex(anchor);
  for (let k = Math.max(first, Math.floor(elapsed / step)); ; k++) {
    const day = addMonths(anchor, k * step);
    if (!isValidDate(day)) return;
    if (day >= from) yield day;
  }
}

export function wormDates(row: Pick<Deworming, 'deworm_date' | 'next_due_date'>, from: string) {
  const due = row.next_due_date ?? '';
  const interval = [1, 2, 3, 6].find(n => addMonths(row.deworm_date, n) === due);
  return cycleDates(interval && due ? row.deworm_date : due, interval ?? 1, interval ? 1 : 0, from);
}

export function reminderDates(row: Pick<Deworming, 'deworm_date' | 'next_due_date'>, now = new Date(), count = 12): string[] {
  const dates: string[] = [];
  const from = localDay(now);
  for (const day of wormDates(row, from)) {
    if (dates.length >= count) break;
    if (reminderTime(day) > now) dates.push(day);
  }
  return dates;
}

export function localDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
