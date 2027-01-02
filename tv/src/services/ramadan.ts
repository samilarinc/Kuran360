import type { PrayerTime } from '../../../src/types';
import { nextFastMeal } from '../../../src/services/prayerTimes';

/** In Ramadan: the next fast-related moment, sahur (imsak) or iftar (akşam); null outside Ramadan */
export function nextRamadanMeal(times: PrayerTime[], now: Date, zone: string): { key: 'sahur' | 'iftar'; at: Date } | null {
  const meal = nextFastMeal(times, now, zone);
  return meal?.day.hicri.includes('Ramazan') ? { key: meal.kind, at: meal.at } : null;
}
