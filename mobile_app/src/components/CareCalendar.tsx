import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { getCarePlans, addPetActivity, getPetActivitiesBetween, getDewormings, getVaccinations, PetActivity, PetProfile } from '../services/PetDatabaseService';
import { buildCareEvents, CareEvent, monthGrid, localDayKey } from '../utils/careCalendar';
import { activityActions } from '../utils/activityActions';

interface Props {
  owner: string;
  pets: PetProfile[];
  selectedPet: string;
  revision: number;
  onChanged: () => void;
  onDelete: (activity: PetActivity) => void;
}

function canAdd(date: Date, now: Date) {
  const threshold = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  return localDayKey(date) >= localDayKey(threshold) && localDayKey(date) <= localDayKey(now);
}

export function CareCalendar({ owner, pets, selectedPet, revision, onChanged, onDelete }: Props) {
  const t = useT();
  const { themePrimary, themeCardBg, themeTextColor, themeSecondaryText, themePrimaryLight, themeAccent } = useSettings();
  const [date, setDate] = useState(() => new Date());
  const [filterId, setFilter] = useState('');
  const [draftId, setDraftPet] = useState('');
  const filter = pets.some(p => p.id === filterId) ? filterId : '';
  const draftPet = pets.some(p => p.id === draftId) ? draftId : '';
  const loaded = useRef('');
  const planEvents = useRef(new Map<string, CareEvent[]>());
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [retry, setRetry] = useState(0);
  const [events, setEvents] = useState<Map<string, CareEvent[]>>(new Map());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const year = date.getFullYear(), month = date.getMonth();
  const monthKey = JSON.stringify([owner, year, month]);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (loaded.current !== monthKey) { loaded.current = ''; setStatus('loading'); }
    const weeks = monthGrid(year, month);
    const end = new Date(weeks[weeks.length - 1][6]);
    end.setDate(end.getDate() + 1);
    Promise.all([getPetActivitiesBetween(owner, weeks[0][0].toISOString(), end.toISOString()),
      getDewormings(owner), getVaccinations(owner), getCarePlans(owner).catch(() => null)]).then(async ([activities, worms, shots, plans]) => {
      const from = localDayKey(weeks[0][0]), through = localDayKey(weeks[weeks.length - 1][6]);
      const monthly = (plans ?? []).filter(p => p.interval_months);
      const first = monthly.map(p => p.anchor_date).sort()[0];
      const history = first ? await getPetActivitiesBetween(owner, new Date(first + 'T00:00:00').toISOString(),
        new Date(Date.now() + 1).toISOString(), [...new Set(monthly.map(p => p.kind))]).catch(() => null) : [];

      if (!active) return;
      const result = buildCareEvents(owner, pets, activities, worms, shots, history ? plans ?? [] : [], history ?? [], from, through);
      if (plans && history) {
        planEvents.current = new Map(Array.from(result, ([day, list]) => [day, list.filter(e => e.id.startsWith('plan-'))]));
      } else if (loaded.current === monthKey) {
        for (const [day, list] of planEvents.current) {
          if (list.length) result.set(day, [...(result.get(day) ?? []), ...list.filter(e => pets.some(p => p.id === e.petId))]);
        }
      } else {
        planEvents.current.clear();
      }
      loaded.current = monthKey;
      setEvents(result);
      setStatus(plans && history ? 'ready' : 'error');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [owner, pets, year, month, revision, retry]));

  const actions = activityActions(t);
  const now = new Date();
  const selected = localDayKey(date);
  const color = (id: string) => pets.find(p => p.id === id)?.theme_color ?? colors.primary;
  const name = (id: string) => pets.find(p => p.id === id)?.name ?? '';
  const visible = (key: string) => loaded.current === monthKey ? (events.get(key) ?? []).filter(e => !filter || e.petId === filter) : [];
  function choose(d: Date) {
    setDate(d);
    setDraftPet('');
  }
  async function save(kind: string) {
    const stamp = new Date();
    if (saving.current || !draftPet || !canAdd(date, stamp)) return;
    saving.current = true;
    setBusy(true);
    try {
      const when = selected === localDayKey(stamp) ? stamp : new Date(year, month, date.getDate(), 12);
      await addPetActivity(owner, kind, undefined, draftPet, when.toISOString());
      setDraftPet('');
      onChanged();
    } catch {
      Alert.alert(t('failed'), t('recap_error'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const ink = { color: themeTextColor };
  function button(label: string, press: () => void, active = false, key = label) {
    return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active, disabled: busy }}
      disabled={busy} onPress={press} style={[styles.button, active && { backgroundColor: themePrimaryLight }]}>
      <Text style={{ color: themeAccent }}>{label}</Text></Pressable>;
  }
  const dayEvents = visible(selected);
  return <View style={[styles.card, { backgroundColor: themeCardBg }]}>
    <Text style={[styles.title, ink]}>{t('care_title')}</Text>
    {pets.length > 1 && <View style={styles.wrap}>
      {button(t('care_all'), () => { setFilter(''); setDraftPet(''); }, !filter)}
      {pets.map(p => button(p.name, () => { setFilter(p.id); setDraftPet(''); }, filter === p.id, p.id))}
    </View>}
    <View style={styles.header}>
      {([-1, 0, 1] as const).map(step => <Pressable key={step} accessibilityRole="button"
        accessibilityLabel={t(step ? step < 0 ? 'care_prev' : 'care_next' : 'care_today')}
        onPress={() => choose(step ? new Date(year, month + step, 1) : new Date())} style={styles.nav}>
        {step ? <MaterialIcons name={step < 0 ? 'chevron-left' : 'chevron-right'} size={24} color={themeAccent} /> :
          <Text style={[styles.title, ink]}>{t('care_month').replace('{year}', String(year)).replace('{month}', String(month + 1))}</Text>}
      </Pressable>)}
    </View>
    <View style={styles.row}>{t('care_week').split(' ').map((label, i) =>
      <Text key={i} style={[styles.weekday, { color: themeSecondaryText }]}>{label}</Text>)}</View>
    {monthGrid(year, month).map(week => <View key={localDayKey(week[0])} style={styles.row}>{week.map(d => {
      const key = localDayKey(d), list = visible(key), picked = key === selected;
      const dots = [...new Map(list.filter(e => !e.daily).map(e => [e.petId + '/' + e.state, e])).values()];
      const done = list.filter(e => e.state === 'done').length;
      const summary = loaded.current === monthKey ? t('care_summary').replace('{done}', String(done)).replace('{due}', String(list.filter(e => e.state === 'due').length)) :
        t(status === 'loading' ? 'loading' : 'memory_load_failed');
      return <Pressable key={key} accessibilityRole="button" accessibilityLabel={key + ', ' + summary}
        accessibilityState={{ selected: picked }} onPress={() => choose(d)} style={styles.cell}>
        <View style={[styles.number, picked && { backgroundColor: themePrimary },
          key === localDayKey(now) && { borderWidth: 2, borderColor: picked ? themeTextColor : themeAccent }]}>
          <Text style={{ color: picked ? colors.white : d.getMonth() === month ? themeTextColor : themeSecondaryText }}>{d.getDate()}</Text>
        </View>
        <View style={styles.dots}>{dots.slice(0, 3).map(e => <View key={e.id} style={[styles.dot,
          { borderColor: e.state === 'missed' ? '#858585' : color(e.petId) }, e.state === 'done' && { backgroundColor: color(e.petId) }]} />)}
          {dots.length > 3 && <Text style={[styles.plus, ink]}>+</Text>}</View>
      </Pressable>;
    })}</View>)}
    <Text style={[styles.title, ink]}>{selected}</Text>
    {status === 'error' && button(t('memory_load_failed'), () => setRetry(v => v + 1))}
    {
      status === 'loading' || !dayEvents.length ? <Text style={{ color: themeSecondaryText }}>{t(status === 'loading' ? 'loading' : 'care_empty')}</Text> :
      dayEvents.map(e => {
        const action = actions.find(a => a.type === e.kind);
        const label = action?.label ?? t(e.kind === 'deworming' ? 'dew_title' : 'health_vaccine');
        const duration = e.durationSeconds;
        return <View key={e.id} style={styles.event}>
          <View style={[styles.dot, { backgroundColor: e.state === 'done' ? color(e.petId) : 'transparent', borderColor: e.state === 'missed' ? '#858585' : color(e.petId) }]} />
          <MaterialIcons name={action?.icon ?? 'medical-services'} size={18} color={themeSecondaryText} />
          <Text style={[styles.details, ink]}>{name(e.petId)} · {label}{'\n'}{e.daily && selected > localDayKey(now) ? (e.minutes ? t('plan_goal') : t('plan_daily')) : e.time ?? t('care_' + e.state)}
            {e.daily && e.minutes ? ' · ' + (selected > localDayKey(now) ? '' : Math.floor((e.seconds ?? 0) / 60) + '/') + t('plan_minutes').replace('{n}', String(e.minutes)) : ''}
            {duration ? ' · ' + Math.floor(duration / 60) + ':' + String(duration % 60).padStart(2, '0') : ''}</Text>
          {e.activity && <Pressable style={styles.nav} accessibilityRole="button" accessibilityLabel={t('delete')}
            onPress={() => onDelete(e.activity!)}><MaterialIcons name="delete-outline" size={20} color={themeSecondaryText} /></Pressable>}
        </View>;
      })}
    {canAdd(date, now) && (draftPet ? <>
      <Text style={[styles.title, ink]}>{t('care_pet').replace('{pet}', name(draftPet))}</Text>
      {pets.length > 1 && <View style={styles.wrap}>{pets.map(p => button(p.name, () => setDraftPet(p.id), p.id === draftPet, p.id))}</View>}
      <View style={styles.wrap}>{actions.map(a => button(a.label, () => void save(a.type)))}</View>
      {button(t('cancel'), () => setDraftPet(''))}
    </> : button(t('care_add'), () => setDraftPet(filter || selectedPet)))}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: 10, borderRadius: 14, gap: 5 },
  title: { fontWeight: '700', fontSize: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  button: { borderRadius: 10, padding: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, height: 44, alignItems: 'center' },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dots: { height: 14, flexDirection: 'row', gap: 2, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, borderWidth: 1 },
  plus: { fontSize: 10 },
  event: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  details: { flex: 1 },
});
