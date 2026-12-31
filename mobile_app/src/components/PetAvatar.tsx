import { useSettings } from '../context/SettingsContext';
import React from 'react';
import { View, Image, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { useT } from '../i18n';

export type PetStatus = 'idle' | 'eating' | 'happy' | 'sleeping' | 'playing' | 'online';

export const STATUS_CONFIG: Record<PetStatus, { label: string; icon: string; color: string }> = {
  idle: { label: '待机中', icon: 'pets', color: colors.slate400 },
  online: { label: '在线中', icon: 'wifi', color: colors.green600 },
  eating: { label: '吃饭中', icon: 'restaurant', color: colors.orange600 },
  happy: { label: '摸鱼中', icon: 'sentiment-very-satisfied', color: colors.primary },
  sleeping: { label: '睡觉中', icon: 'bedtime', color: colors.blue600 },
  playing: { label: '玩耍中', icon: 'sports-esports', color: colors.green600 },
};

export const ALL_STATUSES: PetStatus[] = ['idle', 'online', 'happy', 'eating', 'sleeping', 'playing'];

interface PetAvatarProps {
  imageUrl: string | null;
  status?: PetStatus;
  size?: number;
  onStatusPress?: () => void;
  isVisitor?: boolean;
}

export default function PetAvatar({ imageUrl, status = 'idle', size = 160, onStatusPress, isVisitor = false }: PetAvatarProps) {
  const { hasPetColor, themePrimary, themeAccent } = useSettings();
  const styles = useStyles();
  const t = useT();
  const config = STATUS_CONFIG[status];
  const borderRadius = size / 2;

  const badge = (
    <View style={[styles.statusBadge, { backgroundColor: hasPetColor && status === 'happy' ? themePrimary : config.color }]}>
      <MaterialIcons name={config.icon as any} size={12} color="#fff" />
      <Text style={styles.statusText}>{t(`status_${status}`)}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={[styles.image, { width: size, height: size, borderRadius }]}
        />
      ) : (
        <View style={[styles.placeholder, { width: size, height: size, borderRadius }]}>
          <MaterialIcons name="pets" size={size * 0.35} color={hasPetColor ? themeAccent : themeAccent + '4d'} />
          <Text style={styles.placeholderText}>{isVisitor ? '暂无照片' : '上传宠物照片'}</Text>
        </View>
      )}
      {onStatusPress ? (
        <TouchableOpacity activeOpacity={0.7} onPress={onStatusPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          {badge}
        </TouchableOpacity>
      ) : badge}
    </View>
  );
}

const staticStyles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  image: { borderWidth: 4, borderColor: colors.white },
  statusBadge: {
    position: 'absolute', bottom: 4, right: 4,
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12,
    borderWidth: 2, borderColor: colors.white,
  },
  statusText: { fontSize: 10, fontWeight: '600', color: '#fff' },
});

function useStyles() {
  const { hasPetColor, themePrimaryLight, themePrimary, themeAccent } = useSettings();
  return React.useMemo(() => ({ ...staticStyles, ...StyleSheet.create({
    placeholder: {
      backgroundColor: themePrimaryLight,
      alignItems: 'center', justifyContent: 'center',
      borderWidth: 3, borderColor: themePrimary + '26', borderStyle: 'dashed',
    },
    placeholderText: { fontSize: 12, color: hasPetColor ? themeAccent : themeAccent + '80', marginTop: 6 },
  }) }), [hasPetColor, themePrimaryLight, themePrimary, themeAccent]);
}
