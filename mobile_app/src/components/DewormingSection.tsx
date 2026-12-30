import { currentWormDue } from '../utils/carePlans';
import type { PetProfile } from '../services/PetDatabaseService';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSettings } from '../context/SettingsContext';
import { useT } from '../i18n';
import { addDeworming, deleteDeworming, Deworming, DewormType } from '../services/PetDatabaseService';
import { syncDewormingReminders } from '../services/dewormingReminders';
import { activeDueRecords, addMonths, daysUntil, isValidDate, reminderDates, supersedes, todayStr } from '../utils/deworming';
import type { useStyles as useHealthStyles } from '../screens/HealthScreen';

type Interval = 'none' | 'custom' | 1 | 2 | 3 | 6;
interface Props {
  pet: PetProfile | null;
  userId: string | null;
  petName: string;
  records: Deworming[];
  refresh: () => Promise<void>;
  confirmDelete: (label: string, remove: () => Promise<void>) => void;
  formatDateInput: (text: string) => string;
  styles: ReturnType<typeof useHealthStyles>;
  expanded: boolean;
  header: (open: () => void) => React.ReactNode;
}

export default function DewormingSection({ pet, userId, records, refresh, confirmDelete, formatDateInput, styles, expanded, header }: Props) {
  const t = useT();
  const { themePrimary, themeCardBg, themeTextColor } = useSettings();
  const [visible, setVisible] = useState(false);
  const [type, setType] = useState<DewormType>('both');
  const [date, setDate] = useState(todayStr);
  const [interval, setInterval] = useState<Interval>(1);
  const [custom, setCustom] = useState('');
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const valid = isValidDate(date) && date <= todayStr();
  const due = interval === 'none' ? null : interval === 'custom' ? custom : addMonths(date, interval);
  const future = valid && due && isValidDate(due) && due > date && reminderDates({ deworm_date: date, next_due_date: due }, new Date(), 1)[0];
  const backfill = records.some(row => row.deworm_date > date && (row.deworm_type === 'both' || row.deworm_type === type));
  const active = new Set(activeDueRecords(records).map(row => row.id));
  const open = () => {
    if (busy.current) return;
    setDate(todayStr()); setType('both'); setInterval(1); setCustom(''); setVisible(true);
  };

  async function remove(row: Deworming) {
    if (!userId || busy.current) return;
    busy.current = true;
    try {
      await deleteDeworming(row.id);
      await syncDewormingReminders();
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
      const row = await addDeworming(userId, { deworm_date: date, deworm_type: type, next_due_date: due }, pet?.id);
      inserted = true;
      setVisible(false);
      const ok = await syncDewormingReminders({ ask: true });
      if (!ok && due && !records.some(other => supersedes(other, row))) Alert.alert(t('dew_notify'), t('dew_failed'));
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
      style={[styles.emptyModuleButton, selected && { backgroundColor: themePrimary }]} onPress={press}>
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
        const next = active.has(row.id) ? currentWormDue(row) : row.next_due_date;
        const days = next ? daysUntil(next) : Infinity;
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
          {next && <Text style={[styles.recordDetail, textColor]}>{t('dew_next')}{next}</Text>}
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
            {!!future && !backfill && <Text style={[styles.modalLabel, textColor]}>{t('dew_preview').replace('{date}', future)}</Text>}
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
