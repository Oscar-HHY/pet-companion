import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { ActivityType } from './liveActivity';

export type AvatarSlot = ActivityType | 'idle';
const slots = ['walk', 'bath', 'play', 'idle'] as const;
export type AvatarMap = Partial<Record<AvatarSlot, string | null>>;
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
  for (const slot of slots) {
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
      const names = Object.fromEntries(slots.map(key => [key, map[key]?.split('/').pop() ?? null]));
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(names));
    } catch (error) {
      if (path) await removeFile(path);
      throw error;
    }
    if (previous && !Object.values(map).includes(previous)) await removeFile(previous);
    return map;
  });
  pending = change.then(() => {}, () => {});
  return change;
}

export const saveAvatar = (userId: string, slot: AvatarSlot, url: string) => changeAvatar(userId, slot, url);
export const deleteAvatar = (userId: string, slot: AvatarSlot) => changeAvatar(userId, slot);
