import type { PrayerTime } from '../../../src/types';
import { findPrayerDay } from '../../../src/services/prayerTimes';

const isRamadan = (day?: PrayerTime) => !!day && day.hicri.includes('Ramazan');

const atTime = (date: Date, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m, 0, 0);
};

/** In Ramadan: the next fast-related moment, sahur (imsak) or iftar (akşam); null outside Ramadan */
export function nextRamadanMeal(times: PrayerTime[], now: Date): { key: 'sahur' | 'iftar'; at: Date } | null {
  const today = findPrayerDay(times, now);
  const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrow = findPrayerDay(times, tomorrowDate);
  if (isRamadan(today)) {
    if (now < atTime(now, today!.imsak)) return { key: 'sahur', at: atTime(now, today!.imsak) };
    if (now < atTime(now, today!.aksam)) return { key: 'iftar', at: atTime(now, today!.aksam) };
  }
  // After iftar the next sahur is tomorrow's imsak, while tomorrow is still a fasting day
  return isRamadan(tomorrow) ? { key: 'sahur', at: atTime(tomorrowDate, tomorrow!.imsak) } : null;
}
