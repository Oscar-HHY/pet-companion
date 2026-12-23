// Local push notifications for vaccination and deworming reminders.
// Behaves like an iOS Reminders alert at the scheduled time — banner on lock
// screen + entry in notification center.

import * as Notifications from 'expo-notifications';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from './supabaseClient';
import { loadAvatarMap } from './companionAvatars';
import { getPetProfile } from './PetDatabaseService';
import { Platform } from 'react-native';
import { reminderTime } from '../utils/deworming';

// Foreground presentation: show banner + sound even if user is in the app.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  // Always re-check — a cached `denied` would stick even after the user
  // re-enables in Settings → Pet Companion → Notifications.
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  // Re-prompting after denial is a no-op on iOS; the caller should surface
  // a Settings link. On Android, requestPermissionsAsync still works after
  // the user toggles the permission back on in system settings, so we let
  // the request path run.
  if (existing === 'denied' && Platform.OS === 'ios') return false;
  const { status } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return status === 'granted';
}

export interface VaccinationReminderInput {
  petName: string;
  doseNumber: string;
  nextDueDate: string; // 'YYYY-MM-DD'
  /** Localized strings supplied from the caller so the notification respects user language. */
  titleTemplate: string; // e.g. "Vaccination due"
  bodyTemplate: string;  // e.g. "{pet}'s dose {dose} is due today"
}

/**
 * Schedule a local notification at 9:00 AM on `nextDueDate`.
 * Returns the notification identifier (store it on the row to cancel later)
 * or null if scheduling failed (permission denied, date in the past, etc.).
 */
export async function scheduleVaccinationReminder(
  input: VaccinationReminderInput,
): Promise<string | null> {
  const body = input.bodyTemplate
    .replace('{pet}', input.petName || 'pet')
    .replace('{dose}', input.doseNumber || '?');

  return scheduleDueReminder(input.nextDueDate, input.titleTemplate, body, 'vaccination');
}

export function scheduleDewormingReminder(nextDueDate: string, title: string, body: string) {
  return scheduleDueReminder(nextDueDate, title, body, 'deworming');
}

async function scheduleDueReminder(nextDueDate: string, title: string, body: string, kind: 'vaccination' | 'deworming') {
  const ok = await ensureNotificationPermission();
  if (!ok) return null;

  const parts = nextDueDate.split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map((p) => Number(p));
  if (!y || !m || !d) return null;

  // Local 9:00 AM on the due date.
  const fireAt = reminderTime(nextDueDate);
  if (fireAt.getTime() <= Date.now() + (kind === 'vaccination' ? 60_000 : 0)) return null; // past or imminent — skip

  // Expo's iOS bridge reads uri, while its TypeScript attachment type requires url.
  const attachment = (uri: string) => ({ identifier: 'pet', uri, url: uri, type: null });
  const schedule = (picture?: string) => Notifications.scheduleNotificationAsync({
    content: {
      title, body, sound: Platform.OS === 'ios' ? 'default' : undefined,
      data: { kind, nextDueDate },
      attachments: picture ? [attachment(picture)] : undefined,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
  });
  if (Platform.OS === 'ios' && FileSystem.cacheDirectory) {
    const copy = FileSystem.cacheDirectory + `reminder_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
    try {
      const id = (await supabase.auth.getSession()).data.session?.user.id;
      if (id) {
        const { walk, bath, play } = await loadAvatarMap(id);
        const local = walk || bath || play;
        const profile = local ? null : await getPetProfile(id);
        const source = local || profile?.pixel_avatar_url || profile?.photo_url;
        if (source) {
          if (source.startsWith('file:')) await FileSystem.copyAsync({ from: source, to: copy });
          else if ((await FileSystem.downloadAsync(source, copy)).status !== 200) throw new Error('Unavailable picture');
          return await schedule(copy);
        }
      }
    } catch { /* Keep the reminder when the picture is unavailable. */ }
    finally { await FileSystem.deleteAsync(copy, { idempotent: true }).catch(() => {}); }
  }
  try {
    return await schedule();
  } catch (e) {
    console.warn('[notifications] schedule failed:', (e as Error).message);
    return null;
  }
}

export async function cancelReminder(notificationId: string | null | undefined): Promise<boolean> {
  if (!notificationId) return true;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
    return true;
  } catch (e) {
    console.warn('[notifications] cancel failed:', (e as Error).message);
    return false;
  }
}

/**
 * Dev helper: fire a notification 15s out so you can verify the permission
 * prompt + lock-screen alert path without waiting until 9 AM tomorrow.
 * Returns true if scheduled, false if permission denied.
 */
export async function scheduleTestReminder(title: string, body: string): Promise<boolean> {
  const ok = await ensureNotificationPermission();
  if (!ok) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: Platform.OS === 'ios' ? 'default' : undefined },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 15,
        repeats: false,
      },
    });
    return true;
  } catch (e) {
    console.warn('[notifications] test schedule failed:', (e as Error).message);
    return false;
  }
}
