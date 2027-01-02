import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import type { PrayerTime } from '../../../src/types';
import { PrayerLocation, fetchPrayerTimes, findPrayerLocation } from '../../../src/services/prayerTimes';
import { writeDreamData } from '../services/dreamData';

const STORAGE_KEY = 'tv_prayer_location';

/** The saved prayer location, its times and a clock ticking every second; lives at the app level so the side menu can show the countdown everywhere */
export function usePrayerData() {
  const { t } = useTranslation();
  const [locationId, setLocationId] = React.useState<string | undefined>(undefined);
  const [times, setTimes] = React.useState<PrayerTime[] | null>(null);
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then(saved => setLocationId(saved ?? findPrayerLocation().id))
      .catch(() => { });
  }, []);

  React.useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Again on a new day: a TV stays on for days, and the times are renewed when the year turns
  const day = now.toDateString();
  React.useEffect(() => {
    if (locationId === undefined) return;
    let cancelled = false;
    void fetchPrayerTimes(findPrayerLocation(locationId)).then(result => { if (!cancelled) setTimes(result); });
    return () => { cancelled = true; };
  }, [day, locationId]);

  // The screen saver (a native service) reads the times from a file
  React.useEffect(() => {
    if (times) writeDreamData(times, findPrayerLocation(locationId), t).catch(() => { });
  }, [times, locationId, t]);

  const setLocation = (picked: PrayerLocation) => {
    if (picked.id !== locationId) setTimes(null);
    setLocationId(picked.id);
    AsyncStorage.setItem(STORAGE_KEY, picked.id).catch(() => { });
  };

  return { locationId, location: findPrayerLocation(locationId), times, now, setLocation };
}

export type PrayerData = ReturnType<typeof usePrayerData>;
