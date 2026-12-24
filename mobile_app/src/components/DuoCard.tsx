import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { useT } from '../i18n';
import { AvatarMap, deleteAvatar, duoId, loadAvatarMap } from '../services/companionAvatars';
import type { PetProfile } from '../services/PetDatabaseService';
import { syncPetWidget } from '../services/petWidget';
import { IdlePreview } from './IdlePreview';

interface Props {
  pets: PetProfile[];
  selectedPet: PetProfile;
  avatarMap: AvatarMap;
  generating: boolean;
  themeTextColor: string;
  themeSecondaryText: string;
  themeCardBg: string;
  onGenerate: (partner: PetProfile, own: string, other: string) => Promise<string | null | undefined>;
  canRemove: () => boolean;
}

export function DuoCard({ pets, selectedPet, avatarMap, generating, themeTextColor, themeSecondaryText,
  themeCardBg, onGenerate, canRemove }: Props) {
  const t = useT();
  const [choice, setChoice] = useState<string>();
  const [revision, refresh] = useState(0);
  const [working, setWorking] = useState(false);
  const [data, setData] = useState<{
    partner: PetProfile; own: AvatarMap; other: AvatarMap; pair: AvatarMap;
    source: AvatarMap; choice?: string; pets: PetProfile[];
  }>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    async function read() {
      const others = pets.filter(p => p.id !== selectedPet.id);
      const [own, candidates] = await Promise.all([
        loadAvatarMap(selectedPet.id),
        Promise.all(others.map(async partner => {
          const [other, pair] = await Promise.all([loadAvatarMap(partner.id), loadAvatarMap(duoId(selectedPet.id, partner.id))]);
          return { partner, other, pair };
        })),
      ]);
      const match = candidates.find(c => c.partner.id === choice) ?? candidates.find(c => c.pair.idle)
        ?? candidates.find(c => c.other.idle) ?? candidates[0];
      if (active && match) setData({ ...match, own, source: avatarMap, choice, pets });
    }
    void read();
    return () => { active = false; };
  }, [pets, selectedPet.id, choice, avatarMap, revision]);

  const current = data?.source === avatarMap && data.choice === choice && data.pets === pets ? data : undefined;
  const partner = current?.partner;
  const disabled = generating || working;
  function confirmRemove() {
    if (!partner) return;
    Alert.alert(t('widget_manager_remove_title'), t('widget_manager_remove_body').replace('{label}', t('widget_duo_title')), [
      { text: t('widget_manager_cancel'), style: 'cancel' },
      { text: t('widget_manager_action_remove'), style: 'destructive', onPress: async () => {
        if (!mounted.current || !canRemove()) return;
        setWorking(true);
        try {
          await deleteAvatar(duoId(selectedPet.id, partner.id), 'idle');
          void syncPetWidget();
          if (mounted.current) refresh(n => n + 1);
        } catch {
          if (mounted.current) Alert.alert(t('widget_retry'));
        } finally {
          if (mounted.current) setWorking(false);
        }
      } },
    ]);
  }
  async function generate() {
    if (!partner || !current?.own.idle || !current.other.idle || disabled) return;
    setWorking(true);
    try {
      const uri = await onGenerate(partner, current.own.idle, current.other.idle);
      if (uri && mounted.current) refresh(n => n + 1);
    } finally {
      if (mounted.current) setWorking(false);
    }
  }
  const button = (label: string, press: () => void, selected?: boolean, key = label) => (
    <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ disabled, selected }}
      disabled={disabled} onPress={press} style={{ padding: 10, borderRadius: 10, borderWidth: selected ? 2 : 1,
        borderColor: selected ? themeTextColor : themeSecondaryText, opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: themeTextColor, fontWeight: selected ? '700' : '500' }}>{label}</Text>
    </TouchableOpacity>
  );
  return <View style={{ backgroundColor: themeCardBg, padding: 16, gap: 12, borderRadius: 14, marginBottom: 16 }}>
    <Text style={{ color: themeTextColor, fontSize: 18, fontWeight: '700' }}>{t('widget_duo_title')}</Text>
    <Text style={{ color: themeSecondaryText }}>{t('widget_duo_description')}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {pets.filter(p => p.id !== selectedPet.id).map(p => button(p.name, () => setChoice(p.id), partner?.id === p.id, p.id))}
    </View>
    {current && partner && <>
      {current.pair.idle && <IdlePreview uri={current.pair.idle} size={160} animate />}
      {[!current.own.idle && selectedPet, !current.other.idle && partner].map(p => p &&
        <Text key={p.id} style={{ color: themeSecondaryText }}>{t('widget_duo_missing').replace('{name}', () => p.name)}</Text>)}
      {current.own.idle && current.other.idle && button(t(current.pair.idle ? 'widget_manager_regenerate_btn' : 'widget_generate'), generate)}
      {current.pair.idle && button(t('widget_manager_remove_btn'), confirmRemove)}
    </>}
    {working && generating && <View style={{ flexDirection: 'row', gap: 8 }}>
      <ActivityIndicator color={themeTextColor} /><Text style={{ color: themeSecondaryText }}>{t('widget_idle_wait')}</Text>
    </View>}
  </View>;
}
