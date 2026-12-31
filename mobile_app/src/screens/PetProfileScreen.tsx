import { CarePlanSection } from '../components/CarePlanSection';
import { CareCalendar } from '../components/CareCalendar';
import { activityActions } from '../utils/activityActions';
import { AffinityCard } from '../components/AffinityCard';
import { syncPetWidget } from '../services/petWidget';
import { PetSwitcher } from '../components/PetSwitcher';
import { usePets, selectPet, refreshPets, lockPetSelection } from '../services/petStore';
import React, { useState, useCallback, useEffect } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
  Alert, RefreshControl, KeyboardAvoidingView, Platform, Modal, FlatList, Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import PetAvatar, { PetStatus, STATUS_CONFIG, ALL_STATUSES } from '../components/PetAvatar';
import {
  savePetProfile, getPets, deletePet, PetProfile, addPetActivity, getPetActivities, deletePetActivity,
  uploadPetPhoto, PetActivity,
} from '../services/PetDatabaseService';
import { supabase } from '../services/supabaseClient';
import { PET_THEME_COLORS } from '../theme/petTheme';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { loadAvatarMap } from '../services/companionAvatars';
import {
  startActivity, stopActivity,
  ActivityType, COMPANION_ACTIONS,
} from '../services/liveActivity';

const formatElapsed = (s: number) =>
    `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

function formatTime(isoStr: string): string {
  const d = new Date(isoStr);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function downloadAvatar(url: string, path: string) {
  try {
    const result = await FileSystem.downloadAsync(url, path);
    if (result.status === 200) return result.uri;
  } catch { /* Discard any partial file. */ }
  await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
  return null;
}

export default function PetProfileScreen() {
  const route = useRoute();
  const targetUserId = (route.params as any)?.targetUserId as string | undefined;
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const profileUserId = targetUserId || currentUserId;
  const isOwnPet = !targetUserId || targetUserId === currentUserId;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      setCurrentUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const store = usePets();
  useFocusEffect(useCallback(() => {
    if (isOwnPet && currentUserId) void refreshPets().catch(console.warn);
  }, [isOwnPet, currentUserId]));
  const [visitors, setVisitors] = useState<PetProfile[]>([]);
  const [localId, setLocalId] = useState('');
  useEffect(() => {
    let active = true;
    if (!isOwnPet && profileUserId) getPets(profileUserId).then(rows => { if (active) setVisitors(rows); }).catch(console.warn);
    return () => { active = false; };
  }, [isOwnPet, profileUserId]);
  const pets = isOwnPet ? store.pets : visitors.filter(p => p.owner_id === profileUserId);
  const profile = isOwnPet ? store.selectedPet : pets.find(p => p.id === localId) ?? pets.find(p => p.user_id) ?? pets[0];
  if (isOwnPet && (!store.loaded || store.userId !== currentUserId)) return <ActivityIndicator />;
  return <PetProfileContent key={profile?.id ?? profileUserId} {...{ profileUserId, currentUserId, isOwnPet, profile, pets }} onSelect={isOwnPet ? selectPet : setLocalId} />;
}

function PetProfileContent({ profileUserId, currentUserId, isOwnPet, profile, pets, onSelect }: {
  profileUserId: string | null; currentUserId: string | null; isOwnPet: boolean;
  profile?: PetProfile | null; pets: PetProfile[]; onSelect: (id: string) => void;
}) {
  const styles = useStyles();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = React.useRef(false);
  const insertedId = React.useRef<string | null>(null);
  const releaseLock = React.useRef<(() => void) | null>(null);
  const unlock = () => { releaseLock.current?.(); releaseLock.current = null; };
  useEffect(() => unlock, []);
  const petId = creating ? null : profile?.id ?? null;
  const navigation = useNavigation();
  const { hasPetColor, themePrimary, themeAccent, themeBackground, isDark, themeTextColor, themeSecondaryText, themeCardBg } = useSettings();
  const t = useT();

  const ACTIVITY_ACTIONS = activityActions(t);
  const [refreshing, setRefreshing] = useState(false);
  const handleGoBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else (navigation as any).navigate('Community');
  };

  const backColor = hasPetColor ? themeAccent : isDark ? '#f1f5f9' : colors.warmWood;
  const [petName, setPetName] = useState('');
  const [petBreed, setPetBreed] = useState('');
  const [petAge, setPetAge] = useState('');
  const [petBio, setPetBio] = useState('');
  const [originalPhoto, setOriginalPhoto] = useState<string | null>(null);
  const [pixelAvatarUrl, setPixelAvatarUrl] = useState<string | null>(null);
  const [localAvatarPath, setLocalAvatarPath] = useState<string | null>(null);
  const [petStatus, setPetStatus] = useState<PetStatus>('idle');
  const [isStatusModalVisible, setIsStatusModalVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftColor, setDraftColor] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftBreed, setDraftBreed] = useState('');
  const [draftAge, setDraftAge] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [activityLoading, setActivityLoading] = useState<string | null>(null);

  // ── 灵动陪伴舱状态 ──
  const [activeCompanionType, setActiveCompanionType] = useState<ActivityType | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [avatarMap, setAvatarMap] = useState<Record<string, string | null>>({});

  const [profileState, setProfileState] = useState<'loading' | 'loaded' | 'empty' | 'failed'>('loading');
  const requestId = React.useRef(0);
  const loadProfile = useCallback(async () => {
    if (!profileUserId) return;
    const id = ++requestId.current;
    setProfileState(state => state === 'loaded' ? state : 'loading');
    try {

      if (id !== requestId.current) return;
      if (profile) {
        setPetName(profile.name || '');
        setPetBreed(profile.breed || '');
        setPetAge(profile.age || '');
        setPetBio(profile.bio || '');
        setOriginalPhoto(profile.photo_url || null);
        setPixelAvatarUrl(profile.pixel_avatar_url || null);
        setPetStatus((profile.status as PetStatus) || 'idle');
      } else {
        setPetName(''); setPetBreed(''); setPetAge(''); setPetBio('');
        setOriginalPhoto(null); setPixelAvatarUrl(null); setPetStatus('idle');
      }
      setProfileState(profile ? 'loaded' : 'empty');
    } catch (e: any) {
      if (id !== requestId.current) return;
      setProfileState(state => state === 'loaded' ? state : 'failed');
      console.warn('[PetProfile]', e.message);
    }
  }, [profileUserId, profile]);

  const [calendarRevision, setCalendarRevision] = useState(0);
  const refreshRecords = useCallback(() => setCalendarRevision(value => value + 1), []);

  // 从 WidgetAssetGenerator 返回时刷新 profile + 像素图映射
  useFocusEffect(useCallback(() => {
    if (!isEditing) void loadProfile();
    // 头像缓存按 userId 隔离，避免同设备切换账号时读到上一个账号的像素形象
    let active = true;
    setAvatarMap({});
    if (currentUserId && isOwnPet) loadAvatarMap(profile?.id ?? currentUserId).then(map => {
      if (active) setAvatarMap({ walk: map.walk ?? null, bath: map.bath ?? null, play: map.play ?? null });
    });
    return () => { active = false; requestId.current++; };
  }, [loadProfile, currentUserId, isEditing]));

  // pixel_avatar_url 是 OpenAI 临时 URL（1小时过期）
  // 拿到后立刻下载到本地缓存，保证 Live Activity 调用时不会因 URL 过期而失败
  useEffect(() => {
    setLocalAvatarPath(null);
    if (!pixelAvatarUrl) return;
    let active = true;
    const localUri = (FileSystem.cacheDirectory ?? '') + `companion_pixel_${petId ?? currentUserId}.jpg`;
    downloadAvatar(pixelAvatarUrl, localUri).then(uri => {
      if (active) setLocalAvatarPath(uri);
    });
    return () => { active = false; };
  }, [pixelAvatarUrl, petId, currentUserId]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refreshRecords();
    await (isOwnPet ? refreshPets().catch(console.warn) : loadProfile());
    setRefreshing(false);
  }, [loadProfile, refreshRecords, isOwnPet]);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t('permission_denied'), t('pet_album_permission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      if (!currentUserId) return;
      setUploadingPhoto(true);
      try {
        const remoteUrl = await uploadPetPhoto(currentUserId, petId, result.assets[0].uri);
        setOriginalPhoto(remoteUrl);
        if (petId) await refreshPets();
      } catch (e: any) {
        Alert.alert(t('pet_photo_upload_fail'), e.message);
      } finally {
        setUploadingPhoto(false);
      }
    }
  };

  const startEditing = () => {
    if (activeCompanionType || releaseLock.current) return;
    releaseLock.current = lockPetSelection();
    setDraftColor(profile?.theme_color ?? null);
    setDraftName(petName); setDraftBreed(petBreed); setDraftAge(petAge); setDraftBio(petBio);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!draftName.trim()) { Alert.alert(t('tip'), t('pet_name_required')); return; }
    const name = draftName.trim(), breed = draftBreed.trim(), age = draftAge.trim(), bio = draftBio.trim();
    if (!currentUserId || busy.current || uploadingPhoto) return;
    busy.current = true;
    setSaving(true);
    try {
      const saved = await savePetProfile(currentUserId, petId ?? insertedId.current, { name, breed, age, bio, theme_color: draftColor, photo_url: originalPhoto, status: petStatus });
      insertedId.current = saved.id;
      await refreshPets();
      unlock();
      await selectPet(saved.id);
      setCreating(false);
      setIsEditing(false);
    } catch (e: any) { Alert.alert(t('tip'), e.message); }
    finally { busy.current = false; setSaving(false); }
  };

  const handleCancel = () => { if (!busy.current && !uploadingPhoto) { unlock(); setCreating(false); setIsEditing(false); void loadProfile(); } };
  const switcher = (isOwnPet || pets.length > 1) && <PetSwitcher pets={pets} selected={profile?.id} onSelect={onSelect}
    disabled={!!activeCompanionType || saving || isEditing || uploadingPhoto || !!activityLoading}
    onAdd={isOwnPet ? () => {
      releaseLock.current = lockPetSelection();
      insertedId.current = null;
      setDraftColor(null);
      setCreating(true); setIsEditing(true); setDraftName(''); setDraftBreed(''); setDraftAge(''); setDraftBio('');
      setOriginalPhoto(null); setPetStatus('idle');
    } : undefined} />;
  const confirmRemoval = () => {
    if (!profile || !currentUserId || activeCompanionType || busy.current) return;
    Alert.alert(t('delete_pet'), t('delete_pet_confirm').replace('{pet}', profile.name), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete_pet'), style: 'destructive', onPress: async () => {
        if (busy.current) return;
        busy.current = true; setSaving(true);
        try { await deletePet(currentUserId, profile.id); await refreshPets(); void syncPetWidget(); }
        catch (e: any) { Alert.alert(t('tip'), e.message); }
        finally { busy.current = false; setSaving(false); }
      } },
    ]);
  };

  const handleLogout = () => {
    Alert.alert(t('pet_logout'), t('pet_logout_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('pet_logout_btn'), style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  };

  const handleSelectStatus = async (s: PetStatus) => {
    setPetStatus(s); setIsStatusModalVisible(false);
    if (petId && isOwnPet) {
      try {
        await supabase.from('pets').update({ status: s, updated_at: new Date().toISOString() }).eq('id', petId);
        await refreshPets();
      } catch (e: any) { console.warn('[PetProfile]', e.message); }
    }
  };

  const openStatusPicker = () => setIsStatusModalVisible(true);

  // ── 灵动陪伴舱：计时器 ──
  useEffect(() => {
    if (!activeCompanionType) { setElapsedSeconds(0); return; }
    const id = setInterval(() => setElapsedSeconds(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [activeCompanionType]);



  const handleStartCompanion = async (type: ActivityType) => {
    if (releaseLock.current) return;
    releaseLock.current = lockPetSelection();
    // 优先：使用该活动类型专属的像素图（用户在形象管理页设置的）
    let avatar = avatarMap[type] || null;

    // 备选：通用像素图（本地缓存 / 即时下载）
    if (!avatar) avatar = localAvatarPath;
    for (const url of [pixelAvatarUrl, originalPhoto]) {
      if (avatar) break;
      if (!url) continue;
      const localUri = (FileSystem.cacheDirectory ?? '') + `companion_fallback_${petId ?? currentUserId}.jpg`;
      avatar = await downloadAvatar(url, localUri);
    }

    const result = await startActivity(petName || t('companion_fallback_pet_name'), type, avatar);
    if (result.success) {
      setActiveCompanionType(type);
      setElapsedSeconds(0);
    } else {
      unlock();
      Alert.alert(t('companion_start_failed'), result.error ?? t('companion_unknown_error'));
    }
  };

  const handleStopCompanion = async () => {
    const finishedType = activeCompanionType;
    const finishedDuration = elapsedSeconds;
    await stopActivity(); // 静默处理，无论成功与否都清除本地状态
    unlock();
    setActiveCompanionType(null);
    setElapsedSeconds(0);
    // Record the session into pet_activities only if it ran for at least one second
    if (currentUserId && isOwnPet && finishedType && finishedDuration > 0) {
      try {
        await addPetActivity(currentUserId, finishedType, finishedDuration, profile?.id);
        refreshRecords();
      } catch (e: any) {
        console.warn('addCompanionActivity:', e.message);
      }
    }
  };

  const handleActivity = async (actionType: string) => {
    if (!currentUserId || !isOwnPet) return;
    setActivityLoading(actionType);
    try {
      await addPetActivity(currentUserId, actionType, undefined, profile?.id);
      refreshRecords();
    } catch (e: any) {
      Alert.alert(t('failed'), e.message);
    } finally { setActivityLoading(null); }
  };

  const handleDeleteActivity = (activity: PetActivity) => {
    if (!isOwnPet || activity.id == null) return;
    Alert.alert(
      t('pet_delete_activity_title'),
      t('pet_delete_activity_body'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'), style: 'destructive', onPress: async () => {
            try {
              await deletePetActivity(activity.id as number);
              refreshRecords();
            } catch (e: any) {
              Alert.alert(t('failed'), e.message);
            }
          },
        },
      ],
    );
  };

  if (profileState === 'loading' || profileState === 'failed') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: themeBackground }]}>
        <View style={styles.emptyContainer}>
          {profileState === 'loading' ? <ActivityIndicator color={themeAccent} /> : (
            <TouchableOpacity accessibilityRole="button" onPress={loadProfile} style={styles.createButton}>
              <MaterialIcons name="refresh" size={20} color="#fff" />
              <Text style={[styles.createButtonText, { flexShrink: 1 }]}>{t('memory_load_failed')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const hasProfile = !creating && profileState === 'loaded';

  const statusModal = (
    <Modal visible={isStatusModalVisible} transparent animationType="slide" onRequestClose={() => setIsStatusModalVisible(false)}>
      <Pressable style={styles.modalOverlay} onPress={() => setIsStatusModalVisible(false)}>
        <Pressable style={[styles.modalSheet, { backgroundColor: themeCardBg }]}>
          <View style={styles.modalHandle} />
          <Text style={[styles.modalTitle, { color: themeTextColor }]}>{t('pet_select_status')}</Text>
          <FlatList
            data={ALL_STATUSES}
            keyExtractor={(item) => item}
            scrollEnabled={false}
            renderItem={({ item }) => {
              const cfg = STATUS_CONFIG[item];
              const isActive = item === petStatus;
              return (
                <TouchableOpacity
                  style={[styles.modalOption, isActive && styles.modalOptionActive]}
                  activeOpacity={0.7}
                  onPress={() => handleSelectStatus(item)}
                >
                  <View style={[styles.modalOptionIcon, { backgroundColor: hasPetColor && item === 'happy' ? themePrimary : cfg.color }]}>
                    <MaterialIcons name={cfg.icon as any} size={18} color="#fff" />
                  </View>
                  <Text style={[styles.modalOptionText, { color: themeTextColor }, isActive && styles.modalOptionTextActive]}>
                    {t(`status_${item}`)}
                  </Text>
                  {isActive && <MaterialIcons name="check-circle" size={20} color={themeAccent} />}
                </TouchableOpacity>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );

  // ─── Empty State ───
  if (!hasProfile && !isEditing) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: themeBackground }]}>
        {switcher}
        {statusModal}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.emptyContainer}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeAccent} />}
        >
          {!isOwnPet && (
            <TouchableOpacity style={styles.backBarEmpty} onPress={handleGoBack} activeOpacity={0.7}>
              <Ionicons name="chevron-back" size={22} color={backColor} />
              <Text style={[styles.backText, { color: backColor }]}>{t('back')}</Text>
            </TouchableOpacity>
          )}
          <View style={styles.emptyIconCircle}>
            <MaterialIcons name="pets" size={56} color={hasPetColor ? themeAccent : themeAccent + '4d'} />
          </View>
          <Text style={[styles.emptyTitle, { color: themeTextColor }]}>
            {isOwnPet ? t('pet_no_profile_own') : t('pet_no_profile_other')}
          </Text>
          <Text style={[styles.emptyDesc, { color: themeSecondaryText }]}>
            {isOwnPet ? t('pet_no_profile_desc_own') : t('pet_no_profile_desc_other')}
          </Text>
          {isOwnPet && (
            <>
              <TouchableOpacity style={styles.createButton} activeOpacity={0.85} onPress={startEditing}>
                <MaterialIcons name="add-circle-outline" size={22} color="#fff" />
                <Text style={styles.createButtonText}>{t('pet_create_profile')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.logoutButtonEmpty} activeOpacity={0.85} onPress={handleLogout}>
                <MaterialIcons name="logout" size={18} color={themeAccent} />
                <Text style={styles.logoutButtonText}>{t('pet_logout')}</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ─── Edit / Create Form ───
  if (isEditing) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: themeBackground }]}>
        {switcher}
        {statusModal}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {petId && <TouchableOpacity disabled={saving || !!activeCompanionType || uploadingPhoto} onPress={confirmRemoval}><Text style={{ color: '#c33', padding: 12 }}>{t('delete_pet')}</Text></TouchableOpacity>}
            <View style={styles.formHeader}>
              <TouchableOpacity onPress={handleCancel}>
                <Text style={[styles.formCancel, { color: themeSecondaryText }]}>{t('cancel')}</Text>
              </TouchableOpacity>
              <Text style={[styles.formTitle, { color: themeTextColor }]}>
                {hasProfile ? t('pet_edit_profile') : t('pet_create_profile')}
              </Text>
              <TouchableOpacity onPress={handleSave} disabled={saving || uploadingPhoto}>
                <Text style={styles.formSave}>{t('save')}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.formPhotoSection}>
              <TouchableOpacity onPress={pickImage} activeOpacity={0.8} disabled={uploadingPhoto}>
                <PetAvatar imageUrl={originalPhoto} status={petStatus} size={120} onStatusPress={openStatusPicker} />
                {uploadingPhoto && (
                  <View style={[styles.photoOverlay, { width: 120, height: 120, borderRadius: 60 }]}>
                    <ActivityIndicator color="#fff" />
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.uploadButton} onPress={pickImage} disabled={uploadingPhoto}>
                <MaterialIcons name="photo-camera" size={16} color={themeAccent} />
                <Text style={styles.uploadButtonText}>
                  {uploadingPhoto ? t('pet_uploading') : originalPhoto ? t('pet_change_photo') : t('pet_upload_photo')}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.formCard, { backgroundColor: themeCardBg }]}>
              <Text style={[styles.fieldLabel, { color: themeSecondaryText }]}>{t('pet_name_label')}</Text>
              <TextInput style={[styles.fieldInput, { color: themeTextColor }]} placeholder={t('pet_name_placeholder')} placeholderTextColor={colors.slate400} value={draftName} onChangeText={setDraftName} />
              <Text style={[styles.fieldLabel, { color: themeSecondaryText }]}>{t('pet_breed_label')}</Text>
              <TextInput style={[styles.fieldInput, { color: themeTextColor }]} placeholder={t('pet_breed_placeholder')} placeholderTextColor={colors.slate400} value={draftBreed} onChangeText={setDraftBreed} />
              <Text style={[styles.fieldLabel, { color: themeSecondaryText }]}>{t('pet_age_label')}</Text>
              <TextInput style={[styles.fieldInput, { color: themeTextColor }]} placeholder={t('pet_age_placeholder')} placeholderTextColor={colors.slate400} value={draftAge} onChangeText={setDraftAge} />
              <Text style={[styles.fieldLabel, { color: themeSecondaryText }]}>{t('pet_bio_label')}</Text>
              <TextInput style={[styles.fieldInput, styles.fieldTextArea, { color: themeTextColor }]} placeholder={t('pet_bio_placeholder')} placeholderTextColor={colors.slate400} value={draftBio} onChangeText={setDraftBio} multiline numberOfLines={4} textAlignVertical="top" />
              <Text style={[styles.fieldLabel, { color: themeTextColor }]}>{t('pet_theme_color')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {[null, ...PET_THEME_COLORS].map(color => (
                  <TouchableOpacity key={color ?? 'default'} onPress={() => setDraftColor(color)}
                    accessibilityRole="radio" accessibilityLabel={color ? t('pet_theme_' + color.slice(1)) : t('pet_theme_default')}
                    accessibilityState={{ selected: draftColor === color }}
                    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: color ?? colors.primary,
                      alignItems: 'center', justifyContent: 'center' }}>
                      {draftColor === color && <MaterialIcons name="check" size={20} color="#fff" />}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ─── Profile View ───
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeBackground }]}>
    {switcher}
    {isOwnPet && statusModal}
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeAccent} />}
    >
      {!isOwnPet && (
        <TouchableOpacity style={styles.backBar} onPress={handleGoBack} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color={backColor} />
          <Text style={[styles.backText, { color: backColor }]}>{t('back')}</Text>
        </TouchableOpacity>
      )}

      <View style={styles.hero}>
        {isOwnPet ? (
          <TouchableOpacity onPress={pickImage} activeOpacity={0.8} disabled={uploadingPhoto}>
            <PetAvatar imageUrl={originalPhoto} status={petStatus} size={140} onStatusPress={openStatusPicker} />
            {uploadingPhoto && (
              <View style={styles.photoOverlay}><ActivityIndicator color="#fff" /></View>
            )}
          </TouchableOpacity>
        ) : (
          <PetAvatar imageUrl={originalPhoto} status={petStatus} size={140} isVisitor />
        )}
        <Text style={[styles.petName, { color: themeTextColor }]}>{petName}</Text>
        {(petBreed || petAge) && (
          <Text style={styles.petBreed}>{[petBreed, petAge].filter(Boolean).join(' · ')}</Text>
        )}
        {isOwnPet && (
          <TouchableOpacity style={styles.editProfileButton} onPress={startEditing}>
            <MaterialIcons name="edit" size={14} color={themeAccent} />
            <Text style={styles.editProfileText}>{t('pet_edit_profile')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {isOwnPet && profile && currentUserId && <AffinityCard key={currentUserId + profile.id} userId={currentUserId} petId={profile.id}
        background={themeCardBg} foreground={themeTextColor} secondary={themeSecondaryText} />}
      {isOwnPet && profile && (
        <TouchableOpacity style={[styles.widgetEntry, { backgroundColor: themeCardBg }]}
          onPress={() => (navigation as any).navigate('PetRecap', { petId: profile.id })}>
          <MaterialIcons name="calendar-month" size={22} color={themeAccent} />
          <Text style={[styles.widgetEntryTitle, { color: themeTextColor }]}>{t('recap_title')}</Text>
        </TouchableOpacity>
      )}
      {isOwnPet && (
        <TouchableOpacity style={[styles.widgetEntry, { backgroundColor: themeCardBg }]} activeOpacity={0.85} onPress={() => (navigation as any).navigate('WidgetAssetGenerator')}>
          <View style={styles.widgetEntryIcon}>
            <MaterialIcons name="auto-awesome" size={22} color={themeAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.widgetEntryTitle, { color: themeTextColor }]}>{t('pet_widget_title')}</Text>
            <Text style={[styles.widgetEntryDesc, { color: themeSecondaryText }]}>{t('pet_widget_desc')}</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={themeSecondaryText} />
        </TouchableOpacity>
      )}

      {/* ── 灵动陪伴舱 ── */}
      {isOwnPet && (
        <View style={[styles.companionDock, { backgroundColor: themeCardBg }]}>
          <View style={styles.companionDockHeader}>
            <Text style={styles.companionDockPaw}>🐾</Text>
            <Text style={[styles.companionDockTitle, { color: themeTextColor }]}>{t('companion_dock_title')}</Text>
            {activeCompanionType && (
              <View style={styles.companionLiveBadge}>
                <View style={styles.companionLiveDot} />
                <Text style={styles.companionLiveText}>LIVE</Text>
              </View>
            )}
          </View>

          {activeCompanionType ? (
            /* 活动中：红框停止按钮 */
            <TouchableOpacity
              style={styles.companionStopBtn}
              onPress={handleStopCompanion}
              activeOpacity={0.82}
            >
              <Text style={styles.companionStopEmoji}>🛑</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.companionStopTitle}>{t('companion_stop_title')}</Text>
                <Text style={styles.companionStopSub}>
                  {COMPANION_ACTIONS.find(a => a.type === activeCompanionType)?.emoji}{' '}
                  {t('companion_doing_prefix')}{t(`companion_${activeCompanionType}`)}
                  {'  ·  '}
                  <Text style={styles.companionTimer}>{formatElapsed(elapsedSeconds)}</Text>
                </Text>
              </View>
            </TouchableOpacity>
          ) : (
            /* 待机：三个像素风格按钮 */
            <View style={styles.companionGrid}>
              {COMPANION_ACTIONS.map(action => (
                <TouchableOpacity
                  key={action.type}
                  style={[
                    styles.companionActionBtn,
                    {
                      backgroundColor: action.color + '14',
                      borderColor: action.color + '55',
                      shadowColor: action.color,
                    },
                  ]}
                  activeOpacity={0.75}
                  onPress={() => handleStartCompanion(action.type)}
                >
                  <Text style={styles.companionActionEmoji}>{action.emoji}</Text>
                  <Text style={[styles.companionActionLabel, { color: action.color }]}>{t(`companion_${action.type}`)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}

      <View style={[styles.infoCard, { backgroundColor: themeCardBg }]}>
        <Text style={[styles.sectionTitle, { color: themeTextColor }]}>{t('pet_basic_info')}</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>STATUS</Text>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: hasPetColor && petStatus === 'happy' ? themePrimary : STATUS_CONFIG[petStatus].color }]} />
            <Text style={[styles.infoValue, { color: themeTextColor }]}>{t(`status_${petStatus}`)}</Text>
          </View>
        </View>
        {petBreed ? <View style={styles.infoRow}><Text style={styles.infoLabel}>{t('pet_breed_label')}</Text><Text style={[styles.infoValue, { color: themeTextColor }]}>{petBreed}</Text></View> : null}
        {petAge ? <View style={styles.infoRow}><Text style={styles.infoLabel}>{t('pet_age_label')}</Text><Text style={[styles.infoValue, { color: themeTextColor }]}>{petAge}</Text></View> : null}
        {petBio ? <><Text style={[styles.infoLabel, { marginTop: 8 }]}>{t('pet_bio_label')}</Text><Text style={[styles.infoValue, { lineHeight: 20, color: themeTextColor }]}>{petBio}</Text></> : null}
        {!petBreed && !petAge && !petBio && isOwnPet && (
          <TouchableOpacity style={styles.emptyModule} onPress={startEditing}>
            <MaterialIcons name="edit-note" size={20} color={themeSecondaryText} />
            <Text style={[styles.emptyModuleText, { color: themeSecondaryText }]}>{t('pet_edit_hint')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: themeTextColor }]}>
          {isOwnPet ? t('pet_daily_interaction') : t('pet_activity_log')}
        </Text>
        {isOwnPet && (
          <View style={styles.activityGrid}>
            {ACTIVITY_ACTIONS.map((action) => (
              <TouchableOpacity key={action.type} style={styles.activityBtn} activeOpacity={0.75} onPress={() => handleActivity(action.type)} disabled={activityLoading !== null}>
                <View style={[styles.activityIconCircle, { backgroundColor: action.color + '18' }]}>
                  {activityLoading === action.type ? <ActivityIndicator size="small" color={action.color} /> : <MaterialIcons name={action.icon as any} size={26} color={action.color} />}
                </View>
                <Text style={[styles.activityLabel, { color: themeSecondaryText }]}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {isOwnPet && currentUserId && profile ? (
          <><CarePlanSection key={profile.id} owner={currentUserId} pets={pets} pet={profile} revision={calendarRevision} onChanged={refreshRecords} />
          <CareCalendar owner={currentUserId} pets={pets} selectedPet={profile.id} revision={calendarRevision} onChanged={refreshRecords} onDelete={handleDeleteActivity} /></>
        ) : <VisitorRecords {...{ profileUserId, petId: profile?.id, revision: calendarRevision }} />}
      </View>

      {isOwnPet && (
        <>
          <TouchableOpacity style={[styles.logoutButton, { backgroundColor: themeCardBg }]} activeOpacity={0.85} onPress={handleLogout}>
            <MaterialIcons name="logout" size={20} color={themeAccent} />
            <Text style={styles.logoutButtonText}>{t('pet_logout')}</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
    </SafeAreaView>
  );
}

const staticStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.backgroundLight },
  backBar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  backBarEmpty: { flexDirection: 'row', alignItems: 'center', gap: 4, position: 'absolute', top: 8, left: 16, zIndex: 1 },
  backText: { fontSize: 15, fontWeight: '600', color: colors.warmWood },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 40 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: colors.slate900, textAlign: 'center' },
  emptyDesc: { fontSize: 14, color: colors.slate500, textAlign: 'center', marginTop: 8, lineHeight: 22 },
  createButtonText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  logoutButtonEmpty: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 40, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  formCancel: { fontSize: 15, color: colors.slate500 },
  formTitle: { fontSize: 17, fontWeight: '700', color: colors.slate900 },
  formPhotoSection: { alignItems: 'center', marginBottom: 20 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.slate700, marginBottom: 6, marginTop: 14 },
  fieldTextArea: { height: 100, paddingTop: 12 },
  hero: { alignItems: 'center', paddingVertical: 28 },
  photoOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: 70, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  petName: { fontSize: 28, fontWeight: '800', color: colors.slate900, marginTop: 12 },
  widgetEntryTitle: { fontSize: 14, fontWeight: '700', color: colors.slate900 },
  widgetEntryDesc: { fontSize: 11, color: colors.slate500, marginTop: 2 },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.slate900, marginBottom: 12 },
  infoRow: { marginBottom: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  infoLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 1, color: colors.slate400, textTransform: 'uppercase' },
  infoValue: { fontSize: 14, fontWeight: '500', color: colors.slate900, marginTop: 2 },
  emptyModule: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  emptyModuleText: { fontSize: 13, color: colors.slate400 },
  activityGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  activityBtn: { alignItems: 'center', flex: 1 },
  activityIconCircle: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  activityLabel: { fontSize: 12, fontWeight: '600', color: colors.slate700 },
  timelineTitle: { fontSize: 14, fontWeight: '700', color: colors.slate700, marginBottom: 12 },
  timelineRow: { flexDirection: 'row', minHeight: 48 },
  timelineDotCol: { alignItems: 'center', width: 32, marginRight: 10 },
  timelineDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  timelineLine: { width: 2, flex: 1, backgroundColor: colors.slate200, marginVertical: 4 },
  timelineContent: { flex: 1, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(226,232,240,0.4)' },
  timelineAction: { fontSize: 14, fontWeight: '600', color: colors.slate900 },
  timelineTime: { fontSize: 12, color: colors.slate400, marginTop: 2 },
  timelineDeleteBtn: { paddingHorizontal: 6, paddingTop: 4, alignSelf: 'flex-start' },
  emptyActivityText: { fontSize: 13, color: colors.slate400 },
  shareButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  modalHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.slate200, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.slate900, marginBottom: 16 },
  modalOption: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: 'rgba(226,232,240,0.5)' },
  modalOptionIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  modalOptionText: { fontSize: 15, fontWeight: '500', color: colors.slate900, flex: 1 },

  // ── 灵动陪伴舱 ──────────────────────────────────────────────
  companionDockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  companionDockPaw: { fontSize: 18 },
  companionDockTitle: {
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  companionLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(239,68,68,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
  },
  companionLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ef4444',
  },
  companionLiveText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#ef4444',
    letterSpacing: 0.5,
  },
  // 三个待机按钮（像素风：sharp shadow + 粗边框）
  companionGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  companionActionBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 2,
    shadowOffset: { width: 3, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 0,   // 0 blur → 硬边阴影，像素感
    elevation: 4,
  },
  companionActionEmoji: { fontSize: 30, marginBottom: 5 },
  companionActionLabel: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  // 停止按钮
  companionStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(239,68,68,0.07)',
    borderWidth: 2,
    borderColor: '#ef4444',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
    shadowColor: '#ef4444',
    shadowOffset: { width: 3, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 0,
    elevation: 4,
  },
  companionStopEmoji: { fontSize: 30 },
  companionStopTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ef4444',
    marginBottom: 3,
  },
  companionStopSub: {
    fontSize: 13,
    color: '#ef4444',
    opacity: 0.75,
  },
  companionTimer: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    opacity: 1,
  },
});

function useStyles() {
  const { themePrimary, themeAccent, themePrimaryLight } = useSettings();
  return React.useMemo(() => ({ ...staticStyles, ...StyleSheet.create({
    emptyIconCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: themePrimary + '0f', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
    createButton: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28, height: 52, paddingHorizontal: 32, borderRadius: 14, backgroundColor: themePrimary, shadowColor: themePrimary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.25, shadowRadius: 12, elevation: 6 },
    formSave: { fontSize: 15, fontWeight: '700', color: themeAccent },
    formCard: { marginHorizontal: 20, backgroundColor: colors.white, borderRadius: 14, padding: 20, borderWidth: 1, borderColor: themePrimary + '0d' },
    fieldInput: { height: 48, backgroundColor: 'rgba(128,128,128,0.06)', borderWidth: 1, borderColor: themePrimaryLight, borderRadius: 12, paddingHorizontal: 14, fontSize: 14, color: colors.slate900 },
    uploadButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: themePrimaryLight },
    uploadButtonText: { fontSize: 13, fontWeight: '600', color: themeAccent },
    petBreed: { fontSize: 14, fontWeight: '500', color: themeAccent, marginTop: 2 },
    editProfileButton: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: themePrimaryLight },
    editProfileText: { fontSize: 13, fontWeight: '600', color: themeAccent },
    widgetEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 20, padding: 16, backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: themePrimary + '14' },
    widgetEntryIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: themePrimaryLight, alignItems: 'center', justifyContent: 'center' },
    infoCard: { marginHorizontal: 20, marginBottom: 16, backgroundColor: colors.white, borderRadius: 14, padding: 20, borderWidth: 1, borderColor: themePrimary + '0d' },
    timelineCard: { backgroundColor: colors.white, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: themePrimary + '0d' },
    emptyActivityCard: { alignItems: 'center', paddingVertical: 24, backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: themePrimary + '0d', gap: 8 },
    shareButton: { marginHorizontal: 20, height: 52, backgroundColor: themePrimary, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20, shadowColor: themePrimary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
    logoutButton: { marginHorizontal: 20, height: 52, backgroundColor: colors.white, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, borderWidth: 1, borderColor: themePrimary + '26' },
    logoutButtonText: { color: themeAccent, fontSize: 15, fontWeight: '700' },
    modalOptionActive: { backgroundColor: themePrimary + '0a', borderRadius: 12, marginHorizontal: -4, paddingHorizontal: 8 },
    modalOptionTextActive: { fontWeight: '700', color: themeAccent },
    companionDock: {
      marginHorizontal: 20,
      marginBottom: 16,
      borderRadius: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: themePrimary + '14',
    },
  }) }), [themePrimary, themeAccent, themePrimaryLight]);
}

function VisitorRecords({ profileUserId, petId, revision }: { profileUserId: string | null; petId?: string; revision: number }) {
  const styles = useStyles();
  const t = useT();
  const { themeSecondaryText, themeTextColor, themeCardBg } = useSettings();
  const ACTIVITY_ACTIONS = activityActions(t);
  const ACTIVITY_MAP: Record<string, { label: string; icon: string; color: string }> = {};
  for (const a of ACTIVITY_ACTIONS) {
    ACTIVITY_MAP[a.type] = { label: a.label, icon: a.icon, color: a.color };
  }

  const [activities, setActivities] = useState<PetActivity[]>([]);
  useEffect(() => {
    if (!profileUserId) return;
    let active = true;
    getPetActivities(profileUserId, 20, petId)
      .then(rows => { if (active) setActivities(rows); })
      .catch(console.warn);
    return () => { active = false; };
  }, [profileUserId, petId, revision]);

  return activities.length > 0 ? (
    <View style={[styles.timelineCard, { backgroundColor: themeCardBg }]}>
      <Text style={[styles.timelineTitle, { color: themeSecondaryText }]}>{t('pet_recent_log')}</Text>
      {activities.map((item, index) => {
        const cfg = ACTIVITY_MAP[item.action_type] || { label: item.action_type, icon: 'event', color: colors.slate400 };
        const durationLabel = item.duration_seconds && item.duration_seconds > 0
          ? `  ·  ${formatElapsed(item.duration_seconds)}`
          : '';
        return (
          <View key={item.id ?? index} style={styles.timelineRow}>
            <View style={styles.timelineDotCol}>
              <View style={[styles.timelineDot, { backgroundColor: cfg.color }]}>
                <MaterialIcons name={cfg.icon as any} size={14} color="#fff" />
              </View>
              {index < activities.length - 1 && <View style={styles.timelineLine} />}
            </View>
            <View style={styles.timelineContent}>
              <Text style={[styles.timelineAction, { color: themeTextColor }]}>
                {cfg.label}{durationLabel}
              </Text>
              <Text style={styles.timelineTime}>{item.created_at ? formatTime(item.created_at) : ''}</Text>
            </View>

          </View>
        );
      })}
    </View>
  ) : (
    <View style={[styles.emptyActivityCard, { backgroundColor: themeCardBg }]}>
      <MaterialIcons name="history" size={24} color={colors.slate300} />
      <Text style={[styles.emptyActivityText, { color: themeSecondaryText }]}>
        {t('pet_no_activity')}
      </Text>
    </View>
  );
}
