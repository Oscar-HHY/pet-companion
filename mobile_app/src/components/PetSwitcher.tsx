import { usePets } from '../services/petStore';
import { colors } from '../theme/colors';
import React from 'react';
import { View, Image, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import type { PetProfile } from '../services/PetDatabaseService';

export function PetSwitcher({ pets, selected, onSelect, onAdd, disabled }: {
  pets: PetProfile[]; selected?: string; onSelect: (id: string) => void;
  onAdd?: () => void; disabled?: boolean;
}) {
  const { themeCardBg, themeTextColor } = useSettings();
  const { selectionLocked } = usePets();
  disabled = disabled || selectionLocked;
  const t = useT();
  return <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ padding: 8, gap: 8 }}>
    {pets.map(p => <TouchableOpacity key={p.id} disabled={disabled} accessibilityRole="button"
      accessibilityLabel={p.name} accessibilityState={{ selected: selected === p.id, disabled }}
      onPress={() => onSelect(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8,
        borderRadius: 20, backgroundColor: themeCardBg, borderWidth: 1, borderColor: selected === p.id ? themeTextColor : 'transparent' }}>
      {p.photo_url ? <Image source={{ uri: p.photo_url }} style={{ width: 24, height: 24, borderRadius: 12 }} /> : <Text>🐾</Text>}
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.theme_color ?? colors.primary }} />
      <Text style={{ color: themeTextColor }}>{p.name}</Text>
    </TouchableOpacity>)}
    {onAdd && <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
      accessibilityLabel={t('pet_create_profile')} onPress={onAdd} style={{ padding: 8, backgroundColor: themeCardBg, borderRadius: 20 }}>
      <Text style={{ color: themeTextColor }}>＋</Text>
    </TouchableOpacity>}
  </ScrollView>;
}
