import type { CarePlan, Deworming, PetActivity } from '../services/PetDatabaseService';
import { cycleDates, localDay, supersedes, todayStr, wormDates } from './deworming';

export const GRACE_DAYS = 7;
export function shiftDay(day: string, n: number) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + n);
  return localDay(date);
}
export function currentWormDue(row: Deworming, today = todayStr()) {
  const occurrence = wormDates(row, shiftDay(today, 1 - GRACE_DAYS)).next();
  return occurrence.done ? '' : occurrence.value;
}

function matches(plan: CarePlan, row: PetActivity) {
  return row.user_id === plan.user_id && row.pet_id === plan.pet_id && row.action_type === plan.kind && !!row.created_at;
}
export function dailyProgress(plan: CarePlan, rows: PetActivity[], day = todayStr()) {
  const records = rows.filter(r => matches(plan, r) && localDay(new Date(r.created_at!)) === day);
  const seconds = records.reduce((sum, r) => sum + (r.duration_seconds ?? 0), 0);
  const goal = (plan.minutes ?? 0) * 60;
  return { seconds, goal, done: records.length > 0 && seconds >= goal };
}

function segment(dates: Iterable<string>, end: string | undefined, through: string, today: string) {
  const result: { day: string; state: 'due' | 'missed' }[] = [];
  for (const day of dates) {
    if (day > through || (end && day >= end)) break;
    const missed = shiftDay(day, GRACE_DAYS) <= (end && end < today ? end : today);
    if (missed || !end || end > today) result.push({ day, state: missed ? 'missed' : 'due' });
  }
  return result;
}
export function planOccurrences(plan: CarePlan, rows: PetActivity[], from: string, through: string, today = todayStr()) {
  const months = plan.interval_months;
  if (!months) return [];
  const days = rows.filter(r => matches(plan, r)).map(r => localDay(new Date(r.created_at!)));
  const anchors = [plan.anchor_date, ...new Set(days.filter(d => d > plan.anchor_date && d <= today).sort())];
  return anchors.flatMap((anchor, i) => segment(cycleDates(anchor, months, 1, from), anchors[i + 1], through, today));
}
export function wormOccurrences(row: Deworming, group: Deworming[], from: string, through: string, today = todayStr()) {
  const end = group.filter(r => supersedes(r, row)).map(r => r.deworm_date).sort()[0];
  return segment(wormDates(row, from), end, through, today);
}
