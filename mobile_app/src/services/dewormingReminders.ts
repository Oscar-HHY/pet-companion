import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { translate } from '../i18n';
import { activeDueRecords, addMonths, localDay, reminderDates } from '../utils/deworming';
import { dailyProgress, planOccurrences, shiftDay, wormOccurrences } from '../utils/carePlans';
import { currentVaccinations } from '../utils/vaccinations';
import { getCarePlans, getPetActivitiesBetween, getVaccinations, getDewormings, getPets, PetProfile } from './PetDatabaseService';
import { ensureNotificationPermission, releasePicture, reminderAvatar, reminderPicture, scheduleWithPicture } from './notifications';
import { supabase } from './supabaseClient';

async function sessionId() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user.id;
}

async function reconcile(ask: boolean) {
  const id = await sessionId();
  if (!id) return false;
  const now = new Date(), today = localDay(now);
  const [rows, pets, settings, existing, presented, vaccines, planData] = await Promise.all([
    getDewormings(id), getPets(id), AsyncStorage.getItem('@pet_companion_settings'),
    Notifications.getAllScheduledNotificationsAsync(), Notifications.getPresentedNotificationsAsync(),
    getVaccinations(id).catch(() => null), getCarePlans(id).then(async plans => {
      const first = plans.reduce((day, p) => p.interval_months && p.anchor_date < day ? p.anchor_date : day, today);
      const history = plans.length ? await getPetActivitiesBetween(id, new Date(first + 'T00:00:00').toISOString(),
        new Date(now.getTime() + 1).toISOString(), [...new Set(plans.map(p => p.kind))]) : [];
      return { plans, history };
    }).catch(() => null),
  ]);
  const language = JSON.parse(settings ?? '{}').language === 'en' ? 'en' : 'zh';
  const t = (key: string) => translate(key, language);
  const mainPetId = pets.find(pet => pet.user_id === id)?.id;
  const wormsFor = (petId: string) => rows.filter(r => (r.pet_id ?? mainPetId) === petId);
  if (await sessionId() !== id) return false;
  for (const notification of presented) {
    const { identifier, content } = notification.request;
    const data = content.data;
    const day = String(data?.nextDueDate ?? '');
    let dismiss = false;
    if (data?.kind === 'vaccination') {
      const row = vaccines?.find(r => r.reminder_notification_id === identifier);
      dismiss = shiftDay(day, 7) <= today || (!!vaccines && (!row || !currentVaccinations(vaccines.filter(r =>
        (r.pet_id ?? mainPetId) === (row.pet_id ?? mainPetId))).includes(row)));
    } else if (data?.kind === 'deworming') {
      const row = rows.find(r => r.id === identifier.split(':')[1]);
      dismiss = !row || !wormOccurrences(row, wormsFor(row.pet_id ?? mainPetId ?? ''), day, day).some(o => o.state === 'due');
    } else if (data?.kind === 'plan' && planData) {
      const plan = planData.plans.find(p => p.id === identifier.split(':')[1]);
      const delivered = identifier.endsWith(':daily') ? localDay(new Date(notification.date < 1e12 ? notification.date * 1000 : notification.date)) : day;
      dismiss = !plan || (plan.interval_months ? !planOccurrences(plan, planData.history, day, day).some(o => o.state === 'due')
        : delivered < today || dailyProgress(plan, planData.history, delivered).done);
    }
    if (dismiss) await Notifications.dismissNotificationAsync(identifier);
  }
  type Item = {
    pet: PetProfile; title: string; body: string; pictureVersion: string; date: string;
    identifier: string; kind: 'deworming' | 'plan'; time: string; repeat?: boolean; dailyPlan?: boolean
  };
  const cyclic: Item[] = [], daily: Item[] = [];
  const dailyIds: string[] = [];
  const foreign = existing.filter(n => n.content.data?.kind !== 'deworming' && (!planData || n.content.data?.kind !== 'plan')).length;
  const capacity = Math.max(0, 60 - foreign);
  for (const pet of pets) {
    const name = pet.name?.trim() || t('health_pet');
    const localAvatar = await reminderAvatar(pet.id);
    const pictureVersion = JSON.stringify([pet.id, pet.updated_at, pet.pixel_avatar_url, pet.photo_url,
      ...(localAvatar ? [localAvatar.split('/').pop()] : [])]);
    for (const row of activeDueRecords(wormsFor(pet.id))) {
      const body = t('dew_body').replace(/\{pet\}|\{type\}/g, token => token === '{pet}' ? name : t('dew_' + row.deworm_type));
      for (const date of reminderDates(row, now, 24)) cyclic.push({
        pet, pictureVersion, body, date, time: '09:00',
        title: t('dew_notify'), kind: 'deworming', identifier: `deworm:${row.id}:${date}`
      });
    }
    for (const plan of planData?.plans.filter(p => p.pet_id === pet.id && p.remind_at) ?? []) {
      const time = plan.remind_at!;
      const body = t(plan.interval_months ? 'plan_cycle_body' : plan.minutes ? 'plan_goal_body' : 'plan_daily_body')
        .replace('{activity}', t('plan_activity_' + plan.kind)).replace('{n}', String(plan.minutes)).replace('{pet}', () => name);
      const base = { pet, pictureVersion, time, body, title: t('plan_notice'), kind: 'plan' as const };
      const future = (date: string) => new Date(date + 'T' + time + ':00') > now;
      if (plan.interval_months) {
        for (const { day } of planOccurrences(plan, planData!.history, today, addMonths(today, 25 * plan.interval_months)).filter(o => future(o.day)).slice(0, 24))
          cyclic.push({ ...base, date: day, identifier: `plan:${plan.id}:${day}` });
      } else {
        dailyIds.push(plan.id);
        const start = plan.anchor_date > today ? plan.anchor_date : today;
        for (let i = 0; i <= capacity; i++) {
          const day = shiftDay(start, i);
          if (future(day) && (day !== today || !dailyProgress(plan, planData!.history, today).done))
            daily.push({ ...base, dailyPlan: true, date: day, identifier: `plan:${plan.id}:${day}` });
        }
      }
    }
  }
  const order = (a: Item, b: Item) => a.date.localeCompare(b.date) || a.identifier.localeCompare(b.identifier);
  const reservedCycles = planData ? 0 : existing.filter(n => n.content.data?.kind === 'plan' &&
    !n.content.data.dailyPlan && !n.identifier.endsWith(':daily')).length;
  const wanted = cyclic.sort(order).slice(0, Math.max(0, Math.min(capacity, 24 - reservedCycles)));
  const room = capacity - wanted.length;
  let chosen = daily.sort(order).slice(0, room);
  if (dailyIds.some(id => chosen.filter(item => item.identifier.split(':')[1] === id).length < 7)) {
    chosen = dailyIds.flatMap(id => {
      const first = daily.find(item => item.identifier.split(':')[1] === id);
      if (!first) return [];
      // A DAILY trigger cannot delay its first firing. Keep dated requests until the next sync in that case.
      const nextFire = new Date(today + 'T' + first.time + ':00') > now ? today : shiftDay(today, 1);
      return [first.date === nextFire ? { ...first, repeat: true, identifier: `plan:${id}:daily` } : first];
    }).sort(order).slice(0, room);
    const dated = new Set(chosen.filter(i => !i.repeat).map(i => i.identifier.split(':')[1]));
    chosen.push(...daily.filter(i => dated.has(i.identifier.split(':')[1]) && !chosen.includes(i)).slice(0, room - chosen.length));
  }
  const missing = new Map([...wanted, ...chosen].map(item => [item.identifier, item]));
  if (missing.size) {
    const granted = ask ? await ensureNotificationPermission() : (await Notifications.getPermissionsAsync()).status === 'granted';
    if (!granted) return false;
  }
  const stale: string[] = [];
  for (const { identifier, content } of existing) {
    if (content.data?.kind !== 'deworming' && !(planData && content.data?.kind === 'plan')) continue;
    const wanted = missing.get(identifier);
    if (wanted && content.title === wanted.title && (wanted.kind !== 'plan' || content.data?.time === wanted.time) && content.body === wanted.body && content.data?.pictureVersion === wanted.pictureVersion) missing.delete(identifier);
    else stale.push(identifier);
  }
  if (await sessionId() !== id) return false;
  for (const identifier of stale) await Notifications.cancelScheduledNotificationAsync(identifier);
  let success = true;
  for (const pet of pets) {
    const entries = Array.from(missing.values()).filter(item => item.pet.id === pet.id);
    if (!entries.length) continue;
    const picture = await reminderPicture(pet);
    try {
      for (const { identifier, date, body, pictureVersion, title, kind, time, repeat, dailyPlan } of entries) {
        try {
          await scheduleWithPicture(date, title, body, kind, picture, identifier, pictureVersion, time, repeat, dailyPlan);
        } catch (error) {
          success = false;
          console.warn('[deworming] schedule reminder', identifier, error);
        }
      }
    } finally {
      await releasePicture(picture);
    }
  }
  return success;
}

let pending = Promise.resolve(false);
export function syncDewormingReminders(options?: { ask?: boolean }): Promise<boolean> {
  pending = pending.then(() => reconcile(options?.ask === true)).catch(error => {
    console.warn('[deworming] sync reminders', error);
    return false;
  });
  return pending;
}
