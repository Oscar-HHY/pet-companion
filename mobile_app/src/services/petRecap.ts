import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase as client } from './supabaseClient';

export function monthKey(date: Date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

export async function loadRecap(userId: string, petId: string, month: string) {
  const [year, num] = month.split('-').map(Number);
  const first = new Date(year, num - 1, 1);
  const next = new Date(year, num, 1);
  const start = first.toISOString(), end = next.toISOString();
  const firstDate = month + '-01', nextDate = monthKey(next) + '-01';
  const dayFormat = new Intl.DateTimeFormat('en-CA');
  const count = async (table: string, date: string) => {
    const query = client.from(table).select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('pet_id', petId);
    // Older visit records may only have an entry timestamp.
    const result = date === 'visit_date'
      ? await query.or(`and(visit_date.gte.${firstDate},visit_date.lt.${nextDate}),and(visit_date.is.null,created_at.gte.${start},created_at.lt.${end})`)
      : await query.gte(date, firstDate).lt(date, nextDate);
    if (result.error) throw result.error;
    return result.count ?? 0;
  };
  const weight = async (ascending: boolean) => {
    const result = await client.from('weight_records').select('weight').eq('user_id', userId).eq('pet_id', petId)
      .gte('created_at', start).lt('created_at', end).order('created_at', { ascending })
      .order('id', { ascending }).limit(1).maybeSingle();
    if (result.error) throw result.error;
    return result.data?.weight == null ? null : Number(result.data.weight);
  };
  const [weightStart, weightEnd, vaccinations, dewormings, medicalVisits] = await Promise.all([
    weight(true), weight(false), count('vaccinations', 'vaccine_date'), count('dewormings', 'deworm_date'),
    count('medical_records', 'visit_date'),
  ]);
  const days = new Set<string>();
  const totals = new Map<string, { count: number; seconds: number }>();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from('pet_activities').select('action_type,duration_seconds,created_at')
      .eq('user_id', userId).eq('pet_id', petId).gte('created_at', start).lt('created_at', end)
      .order('created_at').order('id').range(offset, offset + 499);
    if (error) throw error;
    for (const row of data ?? []) {
      days.add(dayFormat.format(new Date(row.created_at)));
      const total = totals.get(row.action_type) ?? { count: 0, seconds: 0 };
      total.count++;
      total.seconds += Number(row.duration_seconds ?? 0);
      totals.set(row.action_type, total);
    }
    if (!data || data.length < 500) break;
  }
  const companion = ['walk', 'bath', 'play'].map(type => totals.get(type));
  return {
    companionMinutes: Math.round(companion.reduce((sum, item) => sum + (item?.seconds ?? 0), 0) / 60),
    companionCount: companion.reduce((sum, item) => sum + (item?.count ?? 0), 0),
    careCount: (totals.get('feed')?.count ?? 0) + (totals.get('clean')?.count ?? 0),
    activeDays: days.size, weightStart, weightEnd, vaccinations, dewormings, medicalVisits,
  };
}

export async function recapText(userId: string, petId: string, month: string, language: 'zh' | 'en') {
  const key = ['recap', userId, petId, month, language].join(':');
  const cache = month < monthKey(new Date());
  if (cache) {
    const saved = await AsyncStorage.getItem(key);
    if (saved) return saved;
  }
  const { data, error } = await client.functions.invoke('pet-recap', {
    body: { pet_id: petId, month, language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
  });
  if (error || !data?.text) throw new Error(error?.context?.status === 429 ? 'ai_limit_reached' : 'recap_error');
  if (cache) await AsyncStorage.setItem(key, data.text);
  return data.text as string;
}
