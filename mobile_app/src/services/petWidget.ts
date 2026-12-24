import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { activeDueRecords, isValidDate } from '../utils/deworming';
import { currentVaccinations } from '../utils/vaccinations';
import { duoId, migrateAvatars, loadAvatarMap } from './companionAvatars';
import { supabase } from './supabaseClient';

import { affinityCacheKey, cachedAffinity, getAffinity, getDecor, levelFor } from './affinity';

const native = Platform.OS === 'ios' && NativeModules.CompanionActivityModule;
let epoch = 0;
let pending: Promise<void> | undefined;
let dirty = false;

export function clearPetWidget() {
  epoch++;
  if (native?.clearPet) void native.clearPet().catch(() => {});
}

async function collect() {
  const generation = epoch;
  const session = async () => (await supabase.auth.getSession()).data.session?.user.id;
  const id = await session();
  if (!id) return;
  const db = await import('./PetDatabaseService');
  const pets = await db.getPets(id);
  const saved = await AsyncStorage.getItem('selected_pet_' + id);
  const main = pets.find(p => p.user_id === id);
  if (main) await migrateAvatars(id, main.id);
  const profile = pets.find(p => p.id === saved) ?? main ?? pets[0];
  const [vaccinations, dewormings, activities, settings, affinity] = await Promise.all([
    db.getVaccinations(id), db.getDewormings(id), db.getPetActivities(id, 100).catch(() => undefined),
    AsyncStorage.getItem('@pet_companion_settings'),
    getAffinity(id, pets.map(p => p.id)).catch(() => undefined),
  ]);
  const next = (kind: string, rows: { next_due_date?: string | null }[]) => {
    const date = rows.map(row => row.next_due_date).filter((d): d is string => !!d && isValidDate(d)).sort()[0];
    return date ? [{ kind, date }] : [];
  };
  if (await session() !== id || epoch !== generation) return;
  if (affinity) await AsyncStorage.setItem(affinityCacheKey(id), JSON.stringify(affinity));
  const points = affinity ?? await cachedAffinity(id);
  const ordered = profile ? [profile, ...pets.filter(p => p.id !== profile.id)] : [undefined];
  const snapshots = await Promise.all(ordered.map(async pet => {
    const avatars = await loadAvatarMap(pet?.id ?? id);
    const poses = Object.fromEntries(Object.entries(avatars).filter(([, uri]) => uri));
    if (!pet && !Object.keys(poses).length) return null;
    if (!poses.walk && !poses.bath && !poses.play && pet?.pixel_avatar_url) poses.walk = pet.pixel_avatar_url;
    const belongs = (row: { pet_id?: string | null }) => !pet || row.pet_id === pet.id;
    const reminders = [
      ...next('vaccination', currentVaccinations(vaccinations.filter(belongs))),
      ...next('deworming', activeDueRecords(dewormings.filter(belongs))),
    ];
    const latest = activities?.find(belongs)?.created_at;
    const lastActivity = activities && (latest ? Date.parse(latest) / 1000 : 0);
    const level = pet && Number.isFinite(points[pet.id]) ? levelFor(points[pet.id]).level : undefined;
    const decor = pet && level ? await getDecor(pet.id, level) : undefined;
    return { level, decor: decor && { rows: decor.rows, colors: decor.colors }, id: pet?.id ?? id, name: pet?.name ?? '', poses, reminders, lastActivity };
  }));
  const duos = [];
  for (const [index, a] of snapshots.entries()) {
    if (!a) continue;
    for (const b of snapshots.slice(index + 1)) {
      if (!b) continue;
      const pair = duoId(a.id, b.id);
      const { idle } = await loadAvatarMap(pair);
      if (idle) duos.push({
        id: pair, name: `${a.name} & ${b.name}`, poses: { idle }, reminders: [...a.reminders, ...b.reminders],
        lastActivity: a.lastActivity !== undefined && b.lastActivity !== undefined
          ? Math.max(a.lastActivity, b.lastActivity) : undefined,
      });
    }
  }
  if (await session() !== id || epoch !== generation) return;
  await native.syncPet(JSON.stringify({
    version: 1, language: JSON.parse(settings ?? '{}').language === 'en' ? 'en' : 'zh',
    pets: [...snapshots.filter(Boolean), ...duos],
  }));
}

export function syncPetWidget(): Promise<void> {
  if (!native?.syncPet) return Promise.resolve();
  dirty = true;
  return pending ??= (async () => {
    do {
      dirty = false;
      try { await collect(); } catch (error) { console.warn('[PetWidget] sync failed', error); }
    } while (dirty);
    pending = undefined;
  })();
}
