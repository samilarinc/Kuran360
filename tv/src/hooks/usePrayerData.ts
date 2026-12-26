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
  const [failed, setFailed] = React.useState(false);
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then(saved => setLocationId(saved ?? findPrayerLocation().id))
      .catch(() => { });
  }, []);

  // Bumped on every reload so a slow response for an earlier location cannot overwrite a newer one
  const requestRef = React.useRef(0);
  const reload = React.useCallback(() => {
    if (locationId === undefined) return;
    const request = ++requestRef.current;
    setFailed(false);
    setTimes(null);
    fetchPrayerTimes(findPrayerLocation(locationId))
      .then(result => { if (request === requestRef.current) setTimes(result); })
      .catch(() => { if (request === requestRef.current) setFailed(true); });
  }, [locationId]);
  React.useEffect(reload, [reload]);

  React.useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // A TV stays on for days: fetch again on a new day (free unless the year turned), keeping what is on screen
  const day = now.toDateString();
  const dayRef = React.useRef(day);
  React.useEffect(() => {
    if (dayRef.current === day || locationId === undefined) return;
    dayRef.current = day;
    const request = requestRef.current;
    fetchPrayerTimes(findPrayerLocation(locationId))
      .then(result => { if (request === requestRef.current) { setTimes(result); setFailed(false); } })
      .catch(() => { });
  }, [day, locationId]);

  // The screen saver (a native service) reads the times from a file
  React.useEffect(() => {
    if (times) writeDreamData(times, findPrayerLocation(locationId), t).catch(() => { });
  }, [times, locationId, t]);

  const setLocation = (picked: PrayerLocation) => {
    setLocationId(picked.id);
    AsyncStorage.setItem(STORAGE_KEY, picked.id).catch(() => { });
  };

  return { locationId, location: findPrayerLocation(locationId), times, failed, now, reload, setLocation };
}

export type PrayerData = ReturnType<typeof usePrayerData>;
