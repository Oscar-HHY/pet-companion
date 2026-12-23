import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import { addDeworming, deleteDeworming, Deworming, DewormType, getDewormings, setDewormingReminderId } from '../services/PetDatabaseService';
import { cancelReminder, scheduleDewormingReminder } from '../services/notifications';
import { activeDueRecords, addMonths, daysUntil, isValidDate, reminderTime, supersedes, todayStr } from '../utils/deworming';
import type { styles as healthStyles } from '../screens/HealthScreen';
import { colors } from '../theme/colors';

type Interval = 'none' | 'custom' | 1 | 2 | 3 | 6;
interface Props {
  userId: string | null;
  petName: string;
  records: Deworming[];
  refresh: () => Promise<void>;
  confirmDelete: (label: string, remove: () => Promise<void>) => void;
  formatDateInput: (text: string) => string;
  styles: typeof healthStyles;
  expanded: boolean;
  header: (open: () => void) => React.ReactNode;
}

export default function DewormingSection({ userId, petName, records, refresh, confirmDelete, formatDateInput, styles, expanded, header }: Props) {
  const t = useT();
  const { themeCardBg, themeTextColor } = useSettings();
  const [visible, setVisible] = useState(false);
  const [type, setType] = useState<DewormType>('both');
  const [date, setDate] = useState(todayStr);
  const [interval, setInterval] = useState<Interval>(1);
  const [custom, setCustom] = useState('');
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const valid = isValidDate(date) && date <= todayStr();
  const due = interval === 'none' ? null : interval === 'custom' ? custom : addMonths(date, interval);
  const future = valid && due && isValidDate(due) && due > date && reminderTime(due).getTime() > Date.now();
  const backfill = records.some(row => row.deworm_date > date && (row.deworm_type === 'both' || row.deworm_type === type));
  const active = new Set(activeDueRecords(records).map(row => row.id));
  const open = () => {
    if (busy.current) return;
    setDate(todayStr()); setType('both'); setInterval(1); setCustom(''); setVisible(true);
  };

  async function scheduleAndPersist(row: Deworming, dueDate: string) {
    let id: string | null = null;
    try {
      const body = t('dew_body').replace(/\{pet\}|\{type\}/g, token =>
        token === '{pet}' ? petName.trim() || t('health_pet') : t('dew_' + row.deworm_type));
      id = await scheduleDewormingReminder(dueDate, t('dew_notify'), body);
      if (!id) return false;
      await setDewormingReminderId(row.id, id);
      return true;
    } catch (error) {
      await cancelReminder(id);
      console.warn('[deworming] schedule reminder', error);
      return false;
    }
  }

  async function remove(row: Deworming) {
    if (!userId || busy.current) return;
    busy.current = true;
    try {
      await deleteDeworming(row.id);
      try {
        if (!await cancelReminder(row.reminder_notification_id)) return;
        const remaining = await getDewormings(userId);
        for (const record of activeDueRecords(remaining)) {
          if (!record.reminder_notification_id && reminderTime(record.next_due_date).getTime() > Date.now()) {
            await scheduleAndPersist(record, record.next_due_date);
          }
        }
      } catch (error) {
        console.warn('[deworming] restore reminders', error);
      }
    } finally {
      busy.current = false;
    }
  }

  async function save() {
    if (!userId || busy.current) return;
    if (!valid) return Alert.alert(t('tip'), t('dew_invalid'));
    if (due !== null && (!isValidDate(due) || due <= date)) return Alert.alert(t('tip'), t('dew_invalid_due'));
    busy.current = true;
    setSaving(true);
    let inserted = false;
    try {
      const row = await addDeworming(userId, { deworm_date: date, deworm_type: type, next_due_date: due });
      inserted = true;
      setVisible(false);
      const existing = await getDewormings(userId);
      let reminderFailed = false;
      if (due && reminderTime(due).getTime() > Date.now() && !existing.some(other => supersedes(other, row))) {
        reminderFailed = !await scheduleAndPersist(row, due);
      }
      for (const older of existing) {
        if (older.reminder_notification_id && supersedes(row, older)) {
          if (!await cancelReminder(older.reminder_notification_id)) continue;
          await setDewormingReminderId(older.id, null).catch(error => console.warn('[deworming] cleanup', error.message));
        }
      }
      if (reminderFailed) Alert.alert(t('dew_notify'), t('dew_failed'));
    } catch (error: any) {
      if (!inserted) Alert.alert(t('health_save_fail'), error.message);
      else if (future && !backfill) Alert.alert(t('dew_notify'), t('dew_failed'));
    } finally {
      if (inserted) await refresh();
      busy.current = false;
      setSaving(false);
    }
  }

  const textColor = { color: themeTextColor };
  const label = (key: string) => <Text style={[styles.modalLabel, textColor]}>{t(key)}</Text>;
  const input = (value: string, change: (value: string) => void) => (
    <TextInput style={[styles.modalInput, textColor]} value={value} placeholder="YYYY-MM-DD" editable={!saving}
      keyboardType="numeric" maxLength={10} onChangeText={text => change(formatDateInput(text))} />
  );
  const chip = (name: string, selected: boolean, press: () => void) => (
    <TouchableOpacity key={name} accessibilityRole="button" accessibilityState={{ selected }} disabled={saving}
      style={[styles.emptyModuleButton, selected && { backgroundColor: colors.primary }]} onPress={press}>
      <Text style={[styles.emptyModuleButtonText, selected && { color: 'white' }]}>{name}</Text>
    </TouchableOpacity>
  );
  return <View style={[styles.sectionCard, { backgroundColor: themeCardBg }]}>
    {header(open)}
    {expanded && <View style={styles.sectionBody}>
      {!records.length && <TouchableOpacity style={styles.emptyModuleCard} onPress={open}>
        <Text style={styles.emptyModuleTitle}>{t('health_no_record')}</Text>
        <Text style={styles.emptyModuleButtonText}>{t('dew_add')}</Text>
      </TouchableOpacity>}
      {records.map(row => {
        const days = row.next_due_date ? daysUntil(row.next_due_date) : Infinity;
        return <View key={row.id} style={styles.recordCard}>
          {active.has(row.id) && days <= 3 && <View style={styles.alertBanner}>
            <MaterialIcons name="warning" size={18} color="#dc2626" />
            <Text style={styles.alertText}>{t(days < 0 ? 'health_vaccine_overdue_label' : days === 0 ? 'health_vaccine_due_today_label' : 'health_vaccine_upcoming_label')}</Text>
          </View>}
          <View style={styles.recordHeader}>
            <Text style={[styles.recordSymptom, textColor, { flex: 1 }]}>{t('dew_' + row.deworm_type)}</Text>
            <TouchableOpacity accessibilityLabel={t('delete')} style={styles.deleteBtn} onPress={() => confirmDelete(t('dew_title'), () => remove(row))}><MaterialIcons name="delete-outline" size={20} color="#dc2626" /></TouchableOpacity>
          </View>
          <Text style={[styles.recordDetail, textColor]}>{t('dew_date')} · {row.deworm_date}</Text>
          {row.next_due_date && <Text style={[styles.recordDetail, textColor]}>{t('dew_next')}{row.next_due_date}</Text>}
        </View>;
      })}
    </View>}
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !saving && setVisible(false)}>
      <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.modalCard, { backgroundColor: themeCardBg, maxHeight: '95%' }]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={[styles.modalTitle, textColor]}>{t('dew_add')}</Text>
            {label('dew_type')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['internal', 'external', 'both'] as const).map(v => chip(t('dew_' + v), type === v, () => setType(v)))}
            </View>
            {label('dew_date')}{input(date, setDate)}
            {label('dew_reminder')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['none', 1, 2, 3, 6, 'custom'] as const).map(v => chip(typeof v === 'string' ? t('dew_' + v) :
                v === 1 ? t('dew_month') : t('dew_months').replace('{n}', String(v)), interval === v, () => setInterval(v)))}
            </View>
            {interval === 'custom' && <>{label('dew_next')}{input(custom, setCustom)}</>}
            {!!future && !backfill && <Text style={[styles.modalLabel, textColor]}>{t('dew_preview').replace('{date}', due!)}</Text>}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} disabled={saving} onPress={() => setVisible(false)}><Text style={styles.modalCancelText}>{t('cancel')}</Text></TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveBtn} disabled={saving} onPress={save}>
                {saving ? <ActivityIndicator color="white" /> : <Text style={styles.modalSaveText}>{t('save')}</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}
