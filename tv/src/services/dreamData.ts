import * as FileSystem from 'expo-file-system/legacy';
import type { TFunction } from 'i18next';
import type { PrayerTime } from '../../../src/types';
import { PRAYER_KEYS, PrayerLocation, findPrayerDay } from '../../../src/services/prayerTimes';
import { placeNames } from '../../../src/utils/placeNames';
import { getSurahsList } from '../../../src/data/quranData';

const DAYS = 14;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The Android screen saver (a native service) cannot run the app's JS, so it reads this file:
 * the coming days' prayer times plus the texts it shows. Verses it takes from quran.db itself.
 */
export async function writeDreamData(times: PrayerTime[], location: PrayerLocation, t: TFunction) {
  const now = new Date();
  const days: Record<string, string[]> = {};
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const entry = findPrayerDay(times, day);
    if (entry) days[isoDay(day)] = PRAYER_KEYS.map(key => entry[key]);
  }
  const data = {
    place: placeNames(location).province,
    labels: PRAYER_KEYS.map(key => t(`prayerTimesScreen.prayers.${key}`)),
    remaining: t('prayerTimesScreen.timeRemaining', { label: '{{label}}' }),
    surahs: getSurahsList().map(surah => surah.name),
    days,
  };
  await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory}dream_data.json`, JSON.stringify(data));
}
