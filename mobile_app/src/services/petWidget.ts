import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { activeDueRecords, isValidDate } from '../utils/deworming';
import { currentVaccinations } from '../utils/vaccinations';
import { loadAvatarMap } from './companionAvatars';
import { supabase } from './supabaseClient';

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
  const [profile, avatars, vaccinations, dewormings, settings] = await Promise.all([
    db.getPetProfile(id), loadAvatarMap(id), db.getVaccinations(id), db.getDewormings(id),
    AsyncStorage.getItem('@pet_companion_settings'),
  ]);
  const poses = Object.fromEntries(Object.entries(avatars).filter(([, uri]) => uri));
  if (!poses.walk && !poses.bath && !poses.play && profile?.pixel_avatar_url) poses.walk = profile.pixel_avatar_url;
  const next = (kind: string, rows: { next_due_date?: string | null }[]) => {
    const date = rows.map(row => row.next_due_date).filter((d): d is string => !!d && isValidDate(d)).sort()[0];
    return date ? [{ kind, date }] : [];
  };
  const reminders = [...next('vaccination', currentVaccinations(vaccinations)), ...next('deworming', activeDueRecords(dewormings))];
  if (await session() !== id || epoch !== generation) return;
  await native.syncPet(JSON.stringify({
    version: 1, language: JSON.parse(settings ?? '{}').language === 'en' ? 'en' : 'zh',
    pets: profile || Object.keys(poses).length ? [{ id, name: profile?.name ?? '', poses, reminders }] : [],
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
