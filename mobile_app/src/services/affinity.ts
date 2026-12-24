import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';
import { supabase } from './supabaseClient';

export const LEVELS = [0, 50, 150, 350, 700] as const;
export function levelFor(points: number) {
  const level = Math.max(1, LEVELS.filter(min => points >= min).length);
  return { level, next: LEVELS[level] ?? null };
}

type DecorId = 'yarn' | 'flower' | 'fish' | 'crown';
type Decor = { id: DecorId; level: number; rows: string[]; colors: Record<string, `#${string}`> };
export const DECORS: Decor[] = [
  { id: 'yarn', level: 2, colors: { x: '#673858', p: '#DF7099', s: '#AE477C', h: '#FFD6DE' },
    rows: [
      '..............','....xxxx......','..xxhpppxx....','.xhhpsspppx...',
      '.xhpsppsspx...','xppspppssppx..','xpsppsspppsx..','xppsspppspsx..',
      '.xssppssppx...','.xppssppssx...','..xxpppsxx....','....xxxx.x..xx',
      '..........xx..','..............',
    ] },
  { id: 'flower', level: 3, colors: { x: '#573A47', p: '#F291AA', h: '#FFF0A6', g: '#6CA877', t: '#D48159' },
    rows: [
      '.....xxx......','....xpppx.....','..xxxpppxxx...','..xpphhhppx...',
      '..xpphhhppx...','...xxpppxx....','....xpppx.....','..xx.xxx.xx...',
      '..xggxgxxgx...','...xxgggxx....','..xxxxxxxxx...','..xhttttttx...',
      '...xtttttx....','....xxxxx.....',
    ] },
  { id: 'fish', level: 4, colors: { x: '#354761', b: '#63BFC6', s: '#388EAB', h: '#D6F8DD' },
    rows: [
      '..............','..............','......xxx.....','.....xssx.....',
      '....xxbbxxx..x','..xxhhbbbbxxxx','.xhhxbbbsbbxsx','xhhbbbbbsbbssx',
      '.xbbbbsbsbbxsx','..xxssssssxx.x','....xxbsxx....','......xx......',
      '..............','..............',
    ] },
  { id: 'crown', level: 5, colors: { x: '#633E46', g: '#EFAB38', h: '#FFF1A3', r: '#BC4864', p: '#F49BA6' },
    rows: [
      '..............','......xx......','.xx...xhx..xx.','.xhx.xhgx.xhx.',
      '.xggxhggxxggx.','..xhgggggggx..','..xggrggrggx..','...xhhhhhhx...',
      '...xggggggx...','..xxxxxxxxxx..','.xppprrrrpppx.','xprrrrrrrrrrrx',
      '.xxrrrrrrrrxx.','...xxxxxxxx...',
    ] },
];

export async function getDecor(petId: string, level: number) {
  const saved = await AsyncStorage.getItem('decor_' + petId);
  const unlocked = DECORS.filter(item => item.level <= level);
  return saved === 'none' ? undefined : unlocked.find(item => item.id === saved) ?? unlocked[unlocked.length - 1];
}
export function setDecor(petId: string, id: DecorId | 'none') {
  return AsyncStorage.setItem('decor_' + petId, id);
}

type Pat = { pet: string; day: string; count: number };
export async function uploadPats(userId: string, petIds: string[]) {
  const native = NativeModules.CompanionActivityModule;
  if (!native?.patCounts) return;
  const pats: Pat[] = JSON.parse(await native.patCounts());
  const own = pats.filter(p => petIds.includes(p.pet) && Number.isInteger(p.count) && p.count > 0);
  if (!own.length) return;
  const table = supabase.from('pet_pats');
  const { data, error } = await table.select('pet_id,day,count').eq('user_id', userId)
    .in('pet_id', petIds).in('day', [...new Set(own.map(p => p.day))]);
  if (error) throw error;
  const stored = new Map(data.map(p => [p.pet_id + p.day, p.count]));
  for (const { pet, day, count } of own) {
    const previous = stored.get(pet + day);
    const capped = Math.min(count, 100000);
    if (previous !== undefined && previous >= capped) continue;
    // Conflict-ignore protects a concurrent insert. The guarded update handles either winner.
    if (previous === undefined) {
      const inserted = await table.upsert({ pet_id: pet, day, count: capped, user_id: userId },
        { onConflict: 'pet_id,day', ignoreDuplicates: true });
      if (inserted.error) throw inserted.error;
    }
    const updated = await table.update({ count: capped }).eq('user_id', userId)
      .eq('pet_id', pet).eq('day', day).lt('count', capped);
    if (updated.error) throw updated.error;
  }
}

export async function getAffinity(userId: string, petIds: string[]): Promise<Record<string, number>> {
  await uploadPats(userId, petIds).catch(error => console.warn('[Affinity] pat upload failed', error));
  const { data, error } = await supabase.rpc('pet_affinity', { tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (error) throw error;
  return Object.fromEntries(data.map((row: { pet_id: string; points: number }) => [row.pet_id, row.points]));
}

export const affinityCacheKey = (userId: string) => 'affinity_' + userId;
export async function cachedAffinity(userId: string): Promise<Record<string, number>> {
  return JSON.parse(await AsyncStorage.getItem(affinityCacheKey(userId)) ?? '{}') ?? {};
}
