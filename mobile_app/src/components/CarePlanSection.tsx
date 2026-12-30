import React, { useCallback, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import PetAvatar from './PetAvatar';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import { activityActions } from '../utils/activityActions';
import { addMonths, localDay, todayStr } from '../utils/deworming';
import { dailyProgress, planOccurrences, shiftDay } from '../utils/carePlans';
import { addPetActivity, CarePlan, deleteCarePlan, getCarePlans, getPetActivities, getPetActivitiesBetween, PetActivity, PetProfile, saveCarePlans } from '../services/PetDatabaseService';
import { ensureNotificationPermission } from '../services/notifications';

interface Props { owner: string; pet: PetProfile; pets: PetProfile[]; revision: number; onChanged(): void }
export function CarePlanSection({ owner, pet, pets, revision, onChanged }: Props) {
  const t = useT(), actions = activityActions(t), today = todayStr();
  const { themeCardBg, themeTextColor, themeSecondaryText, themePrimaryLight, themeAccent } = useSettings();
  const [plans, setPlans] = useState<CarePlan[]>([]), [rows, setRows] = useState<PetActivity[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const [draft, edit] = useState<CarePlan | null>(null);
  const [others, setOthers] = useState<string[]>([]), [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [minuteText, setMinuteText] = useState('');
  const [busy, setBusy] = useState(false), lock = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    getCarePlans(owner).then(async plans => {
      const first = plans.reduce((day, p) => p.pet_id === pet.id && p.interval_months && p.anchor_date < day ? p.anchor_date : day, today);
      const kinds = plans.filter(p => p.pet_id === pet.id).map(p => p.kind);
      const history = kinds.length ? await getPetActivitiesBetween(owner, new Date(first + 'T00:00:00').toISOString(),
        new Date(Date.now() + 1).toISOString(), kinds) : [];
      if (active) { setPlans(plans); setRows(history); setError(false); setLoaded(true); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [owner, pet.id, today, revision, retry]));
  const mine = plans.filter(p => p.pet_id === pet.id);
  const [latestDays, setLatestDays] = useState<Record<string, string>>({});
  async function latestDay(id: string, kind: string) {
    const [row] = await getPetActivities(owner, 1, id, kind);
    const day = row?.created_at && localDay(new Date(row.created_at));
    return day && day <= today ? day : '';
  }
  const manualTime = useRef(false);
  function open(plan?: CarePlan) {
    const kind = actions.find(a => !mine.some(p => p.kind === a.type))?.type;
    if (!kind && !plan) return;
    run(async () => {
      const available = actions.filter(a => plan ? a.type === plan.kind : !mine.some(p => p.kind === a.type));
      const dates = await Promise.all(available.map(async a => [a.type, await latestDay(pet.id, a.type)]));
      setLatestDays(Object.fromEntries(dates));
      manualTime.current = !!plan?.remind_at;
      edit(plan ?? {
        id: '', kind: kind!, pet_id: pet.id, user_id: owner, interval_months: null,
        minutes: null, anchor_date: today, remind_at: '20:00'
      });
      setOthers([]); setMinuteText(String(plan?.minutes ?? '')); setPicker(null);
    });
  }
  function patch(values: Partial<CarePlan>) { edit(d => d && ({ ...d, ...values })); }
  function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    void fn().catch(() => Alert.alert(t('failed'), t('recap_error'))).finally(() => { lock.current = false; setBusy(false); });
  }
  const label = (value: string) => <Text style={{ color: themeTextColor }}>{value}</Text>;
  const button = (value: string, press: () => void, disabled = false, selected = false) =>
    <Pressable key={value} accessibilityRole="button" disabled={busy || disabled} onPress={press}
      style={{ padding: 9, borderRadius: 9, opacity: disabled ? 0.45 : 1, backgroundColor: selected ? themePrimaryLight : undefined }}>
      <Text style={{ color: themeAccent }}>{value}</Text></Pressable>;
  const wrap = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' } as const;
  const withN = (key: string, n: number | string) => t(key).replace('{n}', String(n));
  const named = (key: string) => t(key).replace('{pet}', pet.name);
  const minutesAllowed = draft && !draft.interval_months && ['walk', 'play'].includes(draft.kind);
  const minutes = minutesAllowed && minuteText ? Number(minuteText) : null;
  function save() {
    if (!draft) return;
    run(async () => {
      const { id: _id, created_at: _createdAt, ...values } = draft;
      const updates = await Promise.all([pet.id, ...others].map(async pet_id => ({
        ...values, minutes, pet_id,
        anchor_date: values.interval_months && pet_id !== pet.id ? await latestDay(pet_id, values.kind) || values.anchor_date : values.anchor_date
      })));
      await saveCarePlans(updates);
      edit(null); onChanged();
      if (values.remind_at) {
        if (!await ensureNotificationPermission()) Alert.alert(t('plan_denied'));
        else void import('../services/dewormingReminders').then(m => m.syncDewormingReminders());
      }
    });
  }
  return <View style={{ backgroundColor: themeCardBg, padding: 12, gap: 8, borderRadius: 14 }}>
    <Text style={{ fontSize: 17, fontWeight: '700', color: themeTextColor }}>{named('plan_title')}</Text>
    {error && button(t('memory_load_failed'), () => setRetry(n => n + 1))}
    {mine.map(p => {
      const action = actions.find(a => a.type === p.kind)!;
      const progress = dailyProgress(p, rows, today);
      const next = p.interval_months && planOccurrences(p, rows, shiftDay(today, -6), addMonths(today, 25)).find(o => o.state === 'due');
      const record = (seconds?: number) => run(async () => {
        const row = await addPetActivity(owner, p.kind, seconds, pet.id);
        setRows(old => [...old, row]);
        onChanged();
      });
      return <View key={p.id}>
        <Pressable disabled={busy} onPress={() => open(p)} style={{ gap: 4 }}>
          <View style={wrap}><MaterialIcons name={action.icon} size={22} color={themeAccent} />{label(' ' + action.label)}</View>
          {label([p.interval_months ? withN('plan_monthly', p.interval_months) : [t('plan_daily'), p.minutes && withN('plan_minutes', p.minutes)].filter(Boolean).join(' '), p.remind_at,
          next && (next.day <= today ? t('plan_open') : next.day)].filter(Boolean).join(' · '))}
          {p.minutes && <>{label(t('plan_today') + ' ' + withN('plan_minutes', Math.floor(progress.seconds / 60) + '/' + p.minutes))}
            <View style={{ height: 5, backgroundColor: themePrimaryLight }}><View style={{ height: 5, backgroundColor: themeAccent, width: `${Math.min(100, 100 * progress.seconds / progress.goal)}%` }} /></View></>}
        </Pressable>
        {!progress.done && <View style={wrap}>{p.minutes && [10, 30].map(n => button('+' + n, () => record(n * 60)))}
          {button(t('plan_complete'), () => record(p.minutes ? Math.ceil(progress.goal - progress.seconds) : undefined))}</View>}
      </View>;
    })}
    {loaded && mine.length < actions.length && !error && button(t('plan_add'), () => open())}
    {draft && <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => !busy && edit(null)}>
      <View style={{ flex: 1, backgroundColor: themeCardBg }}>
        <View style={{ alignItems: 'center', padding: 15, backgroundColor: pet.theme_color ?? themePrimaryLight }}>
          <PetAvatar imageUrl={pet.photo_url} size={90} />
          <Text style={{ color: pet.theme_color ? 'white' : themeTextColor, fontSize: 20, fontWeight: '700' }}>{pet.name}</Text>
          <Text style={{ color: pet.theme_color ? 'white' : themeTextColor, fontSize: 16, fontWeight: '600' }}>{named('plan_intro')}</Text>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10 }}>
          <View style={wrap}>{actions.map(a => button(a.label, () => patch({ kind: a.type, anchor_date: draft.interval_months ? latestDays[a.type] || today : today }),
            !!draft.id || mine.some(p => p.kind === a.type), draft.kind === a.type))}</View>
          <View style={wrap}>{[null, draft.interval_months || 1].map(n => button(n ? withN('plan_monthly', n) : t('plan_daily'), () => patch({
            interval_months: n, anchor_date: n ? latestDays[draft.kind] || today : today, remind_at: manualTime.current ? draft.remind_at : draft.remind_at && (n ? '09:00' : '20:00')
          }), !!n === !!draft.interval_months, !!n === !!draft.interval_months))}</View>
          {draft.interval_months ? <>
            <View style={wrap}>{button('−', () => patch({ interval_months: draft.interval_months! - 1 }), draft.interval_months === 1)}
              {label(withN('plan_month_step', draft.interval_months))}{button('+', () => patch({ interval_months: draft.interval_months! + 1 }), draft.interval_months === 24)}</View>
            {button(t('plan_last') + ' · ' + draft.anchor_date, () => setPicker('date'))}
            {label(t('plan_next') + ' · ' + addMonths(draft.anchor_date, draft.interval_months))}
          </> : minutesAllowed && <>{label(t('plan_goal'))}<TextInput keyboardType="number-pad" value={minuteText} onChangeText={setMinuteText}
            style={{ borderWidth: 1, borderColor: themeSecondaryText, color: themeTextColor, padding: 8 }} /></>}
          <View style={wrap}>{label(t('plan_remind'))}<Switch value={!!draft.remind_at} onValueChange={v => { manualTime.current = false; setPicker(null); patch({ remind_at: v ? draft.interval_months ? '09:00' : '20:00' : null }); }} />
            {draft.remind_at && button(draft.remind_at, () => setPicker('time'))}</View>
          {picker && <DateTimePicker mode={picker} value={new Date(draft.anchor_date + 'T' + (draft.remind_at || '09:00') + ':00')}
            maximumDate={picker === 'date' ? new Date() : undefined} onChange={(event, date) => {
              if (Platform.OS !== 'ios') setPicker(null);
              if (date && event.type !== 'dismissed' && picker === 'time') manualTime.current = true;
              if (date && event.type !== 'dismissed') patch(picker === 'date' ? { anchor_date: localDay(date) } : { remind_at: date.toTimeString().slice(0, 5) });
            }} />}
          {pets.length > 1 && label(t('plan_others'))}
          {pets.filter(p => p.id !== pet.id).map(p => <Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{ checked: others.includes(p.id) }} disabled={busy}
            onPress={() => setOthers(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids, p.id])}>
            {label((others.includes(p.id) ? '☑ ' : '☐ ') + p.name + (plans.some(v => v.pet_id === p.id && v.kind === draft.kind) ? ' · ' + t('plan_replace') : ''))}</Pressable>)}
          {button(named('plan_save') + (others.length ? withN('plan_extra', others.length) : ''), save, minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440))}
          {!!draft.id && button(t('delete'), () => Alert.alert(t('plan_delete'), undefined, [{ text: t('cancel'), style: 'cancel' },
          { text: t('delete'), style: 'destructive', onPress: () => run(async () => { await deleteCarePlan(draft.id); edit(null); onChanged(); }) }]))}
          {button(t('cancel'), () => edit(null))}
        </ScrollView>
      </View>
    </Modal>}
  </View>;
}
