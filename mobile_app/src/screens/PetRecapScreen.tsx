import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, NativeModules, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootNavigator';
import type { PetProfile } from '../services/PetDatabaseService';
import { usePets } from '../services/petStore';
import { loadAvatarMap } from '../services/companionAvatars';
import { loadRecap, monthKey, recapText } from '../services/petRecap';
import { PetSwitcher } from '../components/PetSwitcher';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'PetRecap'>;

export default function PetRecapScreen({ route, navigation }: Props) {
  const { pets, userId } = usePets();
  const [petId, setPetId] = useState(route.params.petId);
  const [date, setDate] = useState(() => new Date());
  const { language } = useSettings();
  const t = useT();
  const month = monthKey(date);
  const current = month >= monthKey(new Date());
  const title = date.toLocaleDateString(language, { month: 'long', year: 'numeric' });
  const pet = pets.find(item => item.id === petId && item.owner_id === userId);
  function move(delta: number) {
    setDate(d => new Date(d.getFullYear(), d.getMonth() + delta, 1));
  }
  return <SafeAreaView style={s.page}>
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.bar}><Action label={t('back')} onPress={() => navigation.goBack()} />
        <Text style={s.heading}>{t('recap_title')}</Text></View>
      {pets.length > 1 && <PetSwitcher pets={pets} selected={petId} onSelect={setPetId} />}
      <View style={s.bar}>
        <Action label="‹" hint={t('recap_previous')} onPress={() => move(-1)} />
        <Text style={s.label}>{title}</Text>
        <Action label="›" hint={t('recap_next')} disabled={current} onPress={() => move(1)} />
      </View>
      {pet && userId && <Card key={[userId, petId, month, language].join(':')} {...{ pet, userId, month, title }} />}
    </ScrollView>
  </SafeAreaView>;
}

function Action({ label, hint, disabled, onPress }: { label: string; hint?: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} disabled={disabled}
    style={[s.button, disabled && { opacity: 0.4 }]} onPress={onPress}><Text style={s.label}>{label}</Text></Pressable>;
}

function Card({ pet, userId, month, title }: { pet: PetProfile; userId: string; month: string; title: string }) {
  const t = useT();
  const { language } = useSettings();
  const width = Math.min(340, useWindowDimensions().width - 32);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadRecap>>>();
  const [avatar, setAvatar] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    let active = true;
    loadRecap(userId, pet.id, month).then(result => { if (active) setData(result); })
      .catch(() => { if (active) setFailed(true); });
    loadAvatarMap(pet.id).then(map => { if (active) setAvatar(map.walk || map.play || map.bath || null); });
    return () => { active = false; };
  }, [userId, pet.id, month, attempt]);

  async function write() {
    setWriting(true);
    setError('');
    try { setNote(await recapText(userId, pet.id, month, language)); }
    catch (e) { setError(e instanceof Error && e.message === 'ai_limit_reached' ? e.message : 'recap_error'); }
    finally { setWriting(false); }
  }
  const native = NativeModules.CompanionActivityModule;
  async function share() {
    try { await Share.share({ url: await native.captureView('monthly-recap-card') }); }
    catch { Alert.alert(t('recap_error')); }
  }
  if (failed) return <Action label={t('memory_load_failed')} onPress={() => { setFailed(false); retry(n => n + 1); }} />;
  if (!data) return <ActivityIndicator />;
  const empty = !data.activeDays && data.weightStart == null && !data.vaccinations && !data.dewormings && !data.medicalVisits;
  const weight = data.weightStart === data.weightEnd ? data.weightStart : data.weightStart + ' → ' + data.weightEnd;
  const tiles = [
    ['recap_minutes', data.companionMinutes], ['recap_days', data.activeDays], ['recap_care', data.careCount],
    ['recap_weight', weight == null ? '—' : t('recap_kg').replace('{value}', String(weight))],
  ] as const;
  const uri = avatar || pet.photo_url;
  return <>
    <View testID="monthly-recap-card" collapsable={false} style={[s.card, { width }]}>
      <Text style={s.label}>{title}</Text>
      {uri ? <Image source={{ uri }} style={s.avatar} resizeMode="contain" /> : <Text style={s.heading}>🐾</Text>}
      <Text style={s.heading}>{pet.name}</Text>
      <View style={s.grid}>{tiles.map(([key, value]) => <View style={s.tile} key={key}>
        <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit>{value}</Text><Text style={s.small}>{t(key)}</Text>
      </View>)}</View>
      <Text style={s.small}>{t('recap_health').replace('{v}', String(data.vaccinations))
        .replace('{d}', String(data.dewormings)).replace('{m}', String(data.medicalVisits))}</Text>
      {(empty || !!note) && <Text style={s.note}>{empty ? t('recap_empty') : note}</Text>}
      <Text style={s.footer}>{t('about_app_name')}</Text>
    </View>
    {!empty && <>
      <Action label={t(writing ? 'loading' : 'recap_write')} disabled={writing} onPress={write} />
      <Text style={s.small}>{t('recap_consent')}</Text>
      {!!error && <Text accessibilityLiveRegion="polite" style={s.small}>{t(error)}</Text>}
    </>}
    {Platform.OS === 'ios' && typeof native?.captureView === 'function' && <Action label={t('recap_share')} onPress={share} />}
  </>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fbf4eb' },
  content: { alignItems: 'center', gap: 14, padding: 16, paddingBottom: 40 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  button: { borderRadius: 16, backgroundColor: '#f1ddc6', paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  label: { fontSize: 16, fontWeight: '600', color: '#684429' },
  card: { backgroundColor: '#fffaf1', borderColor: '#e9cfae', borderWidth: 1, borderRadius: 24, padding: 20, alignItems: 'center', gap: 12 },
  avatar: { width: 72, height: 72, borderRadius: 12 },
  heading: { fontSize: 22, fontWeight: '700', color: '#513620' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, width: '100%' },
  tile: { width: '47%', backgroundColor: '#f6e9d7', borderRadius: 14, padding: 10 },
  value: { fontWeight: '700', fontSize: 18, color: '#513620', textAlign: 'center' },
  small: { fontSize: 13, color: '#705840', textAlign: 'center' },
  note: { fontSize: 16, lineHeight: 23, color: '#573e2d' },
  footer: { fontSize: 11, letterSpacing: 1, color: '#896e55' },
});
