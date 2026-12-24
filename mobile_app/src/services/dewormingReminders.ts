import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { translate } from '../i18n';
import { activeDueRecords, reminderDates } from '../utils/deworming';
import { getDewormings, getPets } from './PetDatabaseService';
import { ensureNotificationPermission, releasePicture, reminderPicture, scheduleWithPicture } from './notifications';
import { supabase } from './supabaseClient';

async function sessionId() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user.id;
}

async function reconcile(ask: boolean) {
  const id = await sessionId();
  if (!id) return false;
  const [rows, pets, settings, existing] = await Promise.all([
    getDewormings(id), getPets(id), AsyncStorage.getItem('@pet_companion_settings'),
    Notifications.getAllScheduledNotificationsAsync(),
  ]);
  const language = JSON.parse(settings ?? '{}').language === 'en' ? 'en' : 'zh';
  const t = (key: string) => translate(key, language);
  const title = t('dew_notify');
  const mainPetId = pets.find(pet => pet.user_id === id)?.id;
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.pet_id ?? mainPetId;
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const now = new Date();
  const wanted = pets.flatMap(pet => activeDueRecords(groups.get(pet.id) ?? []).flatMap(row => {
    const name = pet.name?.trim() || t('health_pet');
    const body = t('dew_body').replace(/\{pet\}|\{type\}/g, token =>
      token === '{pet}' ? name : t('dew_' + row.deworm_type));
    const pictureVersion = JSON.stringify([pet.id, pet.updated_at, pet.pixel_avatar_url, pet.photo_url]);
    return reminderDates(row, now).map(date => ({ pictureVersion, identifier: `deworm:${row.id}:${date}`, date, body, pet }));
  }));
  wanted.sort((a, b) => a.date.localeCompare(b.date) || a.identifier.localeCompare(b.identifier));
  const missing = new Map(wanted.slice(0, 48).map(item => [item.identifier, item]));
  if (missing.size) {
    const granted = ask ? await ensureNotificationPermission() : (await Notifications.getPermissionsAsync()).status === 'granted';
    if (!granted) return false;
  }
  const stale: string[] = [];
  for (const { identifier, content } of existing) {
    if (content.data?.kind !== 'deworming') continue;
    const wanted = missing.get(identifier);
    if (wanted && content.title === title && content.body === wanted.body && content.data?.pictureVersion === wanted.pictureVersion) missing.delete(identifier);
    else stale.push(identifier);
  }
  if (await sessionId() !== id) return false;
  for (const identifier of stale) await Notifications.cancelScheduledNotificationAsync(identifier);
  for (const pet of pets) {
    const entries = Array.from(missing.values()).filter(item => item.pet.id === pet.id);
    if (!entries.length) continue;
    const picture = await reminderPicture(pet);
    try {
      for (const { identifier, date, body, pictureVersion } of entries) {
        await scheduleWithPicture(date, title, body, 'deworming', picture, identifier, pictureVersion);
      }
    } finally {
      await releasePicture(picture);
    }
  }
  return true;
}

let pending = Promise.resolve(false);
export function syncDewormingReminders(options?: { ask?: boolean }): Promise<boolean> {
  pending = pending.then(() => reconcile(options?.ask === true)).catch(error => {
    console.warn('[deworming] sync reminders', error);
    return false;
  });
  return pending;
}
