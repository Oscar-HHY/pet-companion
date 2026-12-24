import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { ActivityType } from './liveActivity';

export const motions = ['groom', 'stretch'] as const;
export type Motion = typeof motions[number];
export type AvatarSlot = ActivityType | 'idle' | Motion;
const slots = ['walk', 'bath', 'play', 'idle', ...motions] as const;
export type AvatarMap = Partial<Record<AvatarSlot, string | null>>;
export const duoId = (a: string, b: string) => 'duo_' + [a, b].sort().join('_');
const slotsFor = (id: string): readonly AvatarSlot[] => id.startsWith('duo_') ? ['idle'] : slots;
const storageKey = (userId: string) => `companion_avatar_map_${userId}`;
const directory = (userId: string) => {
  if (!FileSystem.documentDirectory) throw new Error('Documents directory unavailable');
  return `${FileSystem.documentDirectory}companion_avatars/${userId}/`;
};

async function readMap(userId: string): Promise<AvatarMap> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  let stored;
  try { stored = JSON.parse(raw ?? '{}'); } catch { stored = {}; }
  const map: AvatarMap = {};
  for (const slot of slotsFor(userId)) {
    const value = stored?.[slot];
    const name = typeof value === 'string' && value.split('/').pop();
    map[slot] = null;
    if (!name) continue;
    let decoded;
    try { decoded = decodeURIComponent(name); } catch { continue; }
    if (decoded === '.' || decoded === '..' || /[/\\?#]/.test(decoded)) continue;
    const path = directory(userId) + name;
    const info = await FileSystem.getInfoAsync(path);
    if (info.exists && !info.isDirectory) map[slot] = path;
  }
  return map;
}

export const loadAvatarMap = (userId: string): Promise<AvatarMap> => readMap(userId).catch(() => ({}));

const removeFile = (path: string) => FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
let pending = Promise.resolve();
function changeAvatar(userId: string, slot: AvatarSlot, imageUrl?: string) {
  const change = pending.then(async () => {
    const map = await readMap(userId);
    const previous = map[slot];
    const obsolete = [previous];
    if (slot === 'idle' && !userId.startsWith('duo_')) {
      for (const motion of motions) {
        obsolete.push(map[motion]);
        map[motion] = null;
      }
    }
    let path = null;
    if (imageUrl) {
      const dir = directory(userId);
      if (!(await FileSystem.getInfoAsync(dir)).exists) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      }
      const timestamp = Date.now();
      path = dir + `${slot}_${timestamp}.jpg`;
      if (path === previous) path = dir + `${slot}_${timestamp + 1}.jpg`;
    }
    try {
      if (path && imageUrl) {
        const result = await FileSystem.downloadAsync(imageUrl, path);
        if (result.status < 200 || result.status >= 300) throw new Error('Avatar download failed');
      }
      map[slot] = path;
      const names = Object.fromEntries(slotsFor(userId).map(key => [key, map[key]?.split('/').pop() ?? null]));
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(names));
    } catch (error) {
      if (path) await removeFile(path);
      throw error;
    }
    for (const file of obsolete) {
      if (file && !Object.values(map).includes(file)) await removeFile(file);
    }
    return map;
  });
  pending = change.then(() => {}, () => {});
  return change;
}

export const saveAvatar = (userId: string, slot: AvatarSlot, url: string) => changeAvatar(userId, slot, url);
export const deleteAvatar = (userId: string, slot: AvatarSlot) => changeAvatar(userId, slot);

function enqueue(operation: () => Promise<void>) {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

export function migrateAvatars(owner: string, pet: string) {
  return enqueue(async () => {
    if (owner === pet) return;
    const marker = 'companion_avatar_migration_' + owner;
    if (await AsyncStorage.getItem(marker)) {
      await AsyncStorage.removeItem(storageKey(owner));
      await FileSystem.deleteAsync(directory(owner), { idempotent: true });
      await AsyncStorage.removeItem(marker);
    }
    const legacy = await AsyncStorage.getItem(storageKey(owner));
    if (!legacy || await AsyncStorage.getItem(storageKey(pet))) return;
    const map = await readMap(owner);
    await FileSystem.makeDirectoryAsync(directory(pet), { intermediates: true });
    for (const path of new Set(Object.values(map))) {
      if (!path) continue;
      const to = directory(pet) + path.split('/').pop();
      await FileSystem.deleteAsync(to, { idempotent: true });
      await FileSystem.copyAsync({ from: path, to });
    }
    await AsyncStorage.multiSet([[storageKey(pet), legacy], [marker, pet]]);
    await AsyncStorage.removeItem(storageKey(owner));
    await FileSystem.deleteAsync(directory(owner), { idempotent: true });
    await AsyncStorage.removeItem(marker);
  });
}

export function removePetAvatars(id: string) {
  return enqueue(async () => {
    const prefix = storageKey('duo_');
    const keys = (await AsyncStorage.getAllKeys()).filter(key =>
      key.startsWith(prefix) && key.slice(prefix.length).split('_').includes(id));
    for (const key of [...keys, storageKey(id)]) {
      await removeFile(directory(key.slice(storageKey('').length)));
      await AsyncStorage.removeItem(key);
    }
  });
}
