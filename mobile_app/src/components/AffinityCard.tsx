import { useSettings } from '../context/SettingsContext';
import React, { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useT } from '../i18n';
import { affinityCacheKey, cachedAffinity, DECORS, getAffinity, getDecor, LEVELS, levelFor, setDecor } from '../services/affinity';
import { syncPetWidget } from '../services/petWidget';

type Choice = Parameters<typeof setDecor>[1];
type Props = { userId: string; petId: string; background: string; foreground: string; secondary: string };
const accent = '#CD527D';

function Pixels({ decor }: { decor: typeof DECORS[number] }) {
  return <View accessible={false} style={{ width: 28, height: 28 }}>
    {decor.rows.map((row, y) => {
      const runs = [];
      for (let x = 0; x < row.length;) {
        const start = x++;
        while (row[x] === row[start]) x++;
        const color = decor.colors[row[start]];
        if (color) runs.push(<View key={start} style={{ position: 'absolute', left: start * 2, top: y * 2,
          height: 2, width: (x - start) * 2, backgroundColor: color }} />);
      }
      return <React.Fragment key={y}>{runs}</React.Fragment>;
    })}
  </View>;
}

export function AffinityCard({ userId, petId, background, foreground, secondary }: Props) {
  const styles = useStyles();
  const t = useT();
  const generation = useRef(0);
  const saving = useRef(false);
  const [state, setState] = useState<{ points: number; choice: Choice }>();
  useFocusEffect(useCallback(() => {
    async function load() {
      const token = ++generation.current;
      try {
        const fresh = await getAffinity(userId, [petId]).catch(() => undefined);
        if (token !== generation.current) return;
        const totals = fresh ?? await cachedAffinity(userId);
        if (fresh) await AsyncStorage.setItem(affinityCacheKey(userId), JSON.stringify(fresh));
        const points = totals[petId];
        if (!Number.isFinite(points)) return;
        const decor = await getDecor(petId, levelFor(points).level);
        if (token === generation.current) setState({ points, choice: decor?.id ?? 'none' });
      } catch { /* Keep the last displayed value while offline. */ }
    }
    void load();
    const listener = AppState.addEventListener('change', next => { if (next === 'active') void load(); });
    return () => { generation.current++; listener.remove(); };
  }, [userId, petId]));

  if (!state) return null;
  const { level, next } = levelFor(state.points);
  const floor = LEVELS[level - 1];
  const progress = next ? (state.points - floor) / (next - floor) : 1;
  async function choose(choice: Choice) {
    if (saving.current) return;
    saving.current = true;
    const token = ++generation.current;
    try {
      await setDecor(petId, choice);
      if (token === generation.current) setState(old => old && { ...old, choice });
      void syncPetWidget();
    } catch { /* Keep the saved selection. */ }
    finally { saving.current = false; }
  }
  return <View style={[styles.card, { backgroundColor: background }]}>
    <Text style={{ color: foreground, fontWeight: '700' }}>{t('affinity_title')} · {t('affinity_level_' + level)}</Text>
    <Text style={{ color: accent }}>{'♥'.repeat(level)}{'♡'.repeat(5 - level)}</Text>
    <View style={styles.track}><View style={{ width: `${progress * 100}%`, height: 5, backgroundColor: accent }} /></View>
    <Text style={{ color: foreground }}>{next ? t('affinity_next').replace('{n}', String(next - state.points)) : t('affinity_max')}</Text>
    <Text style={{ color: secondary, fontSize: 12 }}>{t('affinity_earn')}</Text>
    <View style={styles.choices}>{[...DECORS, undefined].map(decor => {
      const id = decor?.id ?? 'none';
      const label = t('affinity_' + id);
      const locked = !!decor && decor.level > level;
      const requirement = decor && t('affinity_requirement').replace('{n}', String(decor.level));
      const selected = state.choice === id;
      return <Pressable key={id} accessibilityRole="button" accessibilityLabel={locked ? label + ', ' + requirement : label}
        accessibilityState={{ disabled: locked, selected }} disabled={locked} onPress={() => void choose(id)}
        style={[styles.choice, { opacity: locked ? 0.48 : 1, borderColor: selected ? accent : 'transparent' }]}>
        {decor ? <Pixels decor={decor} /> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: foreground, fontSize: 11 }}>{locked ? requirement : label}</Text>
      </Pressable>;
    })}</View>
  </View>;
}

const staticStyles = StyleSheet.create({
  track: { height: 5, backgroundColor: 'rgba(205,82,125,0.22)', borderRadius: 3, overflow: 'hidden' },
  choices: { flexDirection: 'row', gap: 3 },
  choice: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 8 },
});

function useStyles() {
  const { themePrimary } = useSettings();
  return React.useMemo(() => ({ ...staticStyles, ...StyleSheet.create({
    card: { marginHorizontal: 20, marginBottom: 20, padding: 16, borderRadius: 14, borderWidth: 1,
      borderColor: themePrimary + '14', gap: 6 },
  }) }), [themePrimary]);
}
