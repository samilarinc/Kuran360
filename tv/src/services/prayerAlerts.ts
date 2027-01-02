import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { PrayerTime } from '../../../src/types';
import { PRAYER_KEYS, findPrayerDay } from '../../../src/services/prayerTimes';
import { placeInstant, placeNow } from '../../../src/utils/placeTime';

const STORAGE_KEY = 'tv_prayer_alerts';
const CHANNEL_ID = 'prayer-times';
/** How many days ahead are scheduled; the plan is renewed whenever the screen opens */
const DAYS_AHEAD = 7;

export const loadAlertsEnabled = async () => (await AsyncStorage.getItem(STORAGE_KEY)) === '1';
export const saveAlertsEnabled = (on: boolean) => AsyncStorage.setItem(STORAGE_KEY, on ? '1' : '0');

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Asks for permission when needed; resolves to whether notifications may be shown */
export async function ensureAlertPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Prayer times',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Bumped by every new plan and by cancelling, so a loop still scheduling an older plan stops
let currentPlan = 0;

export const cancelPrayerAlerts = () => {
  currentPlan++;
  return Notifications.cancelAllScheduledNotificationsAsync();
};

/** Replaces all scheduled notifications with the coming days' prayer times */
export async function schedulePrayerAlerts(times: PrayerTime[], zone: string, labelOf: (key: string) => string, place: string, body: (prayer: string) => string) {
  const plan = ++currentPlan;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = new Date();
  const today = placeNow(zone, now);
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    const entry = findPrayerDay(times, day);
    if (!entry) continue;
    for (const key of PRAYER_KEYS) {
      const at = placeInstant(zone, day, entry[key]);
      if (at <= now) continue;
      if (plan !== currentPlan) return;
      await Notifications.scheduleNotificationAsync({
        content: { title: labelOf(key), body: `${body(labelOf(key))} · ${place}` },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
      });
    }
  }
}
