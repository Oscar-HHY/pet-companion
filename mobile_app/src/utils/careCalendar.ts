import type { CarePlan, Deworming, PetActivity, PetProfile, Vaccination } from '../services/PetDatabaseService';
import { dailyProgress, planOccurrences, shiftDay, wormOccurrences } from './carePlans';
import { todayStr } from './deworming';
import { currentVaccinations } from './vaccinations';
import { activityActions } from './activityActions';

type ActivityKind = ReturnType<typeof activityActions>[number]['type'];
export interface CareEvent {
  id: string;
  petId: string;
  kind: ActivityKind | 'deworming' | 'vaccination';
  day: string;
  time?: string;
  durationSeconds?: number;
  state: 'done' | 'due' | 'missed';
  daily?: boolean;
  minutes?: number | null;
  seconds?: number;
  activity?: PetActivity;
}

const pad = (value: number) => String(value).padStart(2, '0');
export function localDayKey(timestamp: string | Date) {
  const d = typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Month uses the JavaScript zero-based convention.
export function monthGrid(year: number, month: number): Date[][] {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const weeks = Math.ceil((offset + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) =>
    new Date(year, month, 1 - offset + w * 7 + d)));
}

const knownActions = activityActions(key => key);
export function buildCareEvents(owner: string, pets: PetProfile[], activities: PetActivity[],
  dewormings: Deworming[], vaccinations: Vaccination[], plans: CarePlan[], history: PetActivity[], from: string, through: string): Map<string, CareEvent[]> {
  const events = new Map<string, CareEvent[]>();
  function add(event: CareEvent) {
    const list = events.get(event.day);
    if (list) list.push(event);
    else events.set(event.day, [event]);
  }
  for (const pet of pets) {
    const petId = pet.id;
    const belongs = (row: { user_id: string; pet_id?: string | null }) =>
      row.user_id === owner && (row.pet_id === petId || (row.pet_id == null && pet.user_id === owner));
    for (const [i, activity] of activities.entries()) {
      if (!belongs(activity) || !activity.created_at) continue;
      const action = knownActions.find(a => a.type === activity.action_type);
      if (!action) continue;
      const date = new Date(activity.created_at);
      add({ id: 'activity-' + (activity.id ?? i), petId, kind: action.type, day: localDayKey(date),
        time: pad(date.getHours()) + ':' + pad(date.getMinutes()), state: 'done', activity,
        durationSeconds: activity.duration_seconds ?? undefined });
    }
    const worms = dewormings.filter(belongs);
    const shots = vaccinations.filter(belongs);
    function medical(kind: 'deworming' | 'vaccination', id: string, day: string, state: CareEvent['state']) {
      if (day) add({ id: [petId, kind, id, state].join('/'), petId, kind, day, state });
    }
    for (const r of worms) medical('deworming', r.id, r.deworm_date, 'done');
    for (const r of worms) for (const occurrence of wormOccurrences(r, worms, from, through))
      medical('deworming', r.id, occurrence.day, occurrence.state);
    for (const plan of plans.filter(belongs)) {
      const base = { petId, kind: plan.kind, id: 'plan-' + plan.id };
      if (plan.interval_months) {
        for (const occurrence of planOccurrences(plan, history, from, through)) add({ ...base, ...occurrence });
      } else {
        const today = todayStr();
        for (let day = from > plan.anchor_date ? from : plan.anchor_date; day <= through; day = shiftDay(day, 1)) {
          const { done, seconds } = dailyProgress(plan, activities, day);
          add({ ...base, day, seconds, minutes: plan.minutes, daily: true, state: done ? 'done' : day < today ? 'missed' : 'due' });
        }
      }
    }
    for (const [i, r] of shots.entries()) medical('vaccination', r.id ?? String(i), r.vaccine_date, 'done');
    for (const r of currentVaccinations(shots)) medical('vaccination', r.id ?? String(shots.indexOf(r)), r.next_due_date, 'due');
  }
  return events;
}
