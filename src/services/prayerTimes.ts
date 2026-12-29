import { PermissionsAndroid, Platform } from 'react-native';
import { isViewAsActive } from '@/services/viewAsMode';
import * as Location from 'expo-location';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TFunction } from 'i18next';
import { PrayerTime } from '@/types';
import { HAS_VC56_NATIVE } from '@/constants/nativeFeatures';
import locations from '@/data/locations.json';
import { getDistanceKm } from '@/utils/qibla';
import { PlannedReminder, SpecialDayReminderSettings, planSpecialDayReminders } from '@/utils/specialDayReminders';
import { diyanetHijriText, learnMonthStarts } from '@/utils/hijriCalendar';
import { isFastingDay, isRamadanDay } from '@/utils/fasting';
import { POSITION_TIMEOUT_MS, withTimeout } from '@/services/places';
import { desktopSoundUrl } from '@/services/desktopPrayerNotification';
import { PrayerNotification, PrayerNotificationConfig, PrayerWidgetData } from '../../modules/prayer-notification';

/** Prayer times data: one JSON file per location (Diyanet times), downloaded from kuran360.com and cached. */

export interface PrayerLocation {
    id: string;
    cityName: string;
    districtName: string | null;
    fileName: string;
}

export const PRAYER_LOCATIONS = locations as PrayerLocation[];
export const DEFAULT_PRAYER_LOCATION_ID = '9541'; // İstanbul

export const PRAYER_KEYS = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'] as const;

const CACHE_PREFIX = 'prayerTimes.file.';
const TRAVEL_MODE_KEY = 'prayerTimes.travelMode';
// v2: Yozgat and Zonguldak centres were added, so the place is looked up again instead of keeping a district picked for them
const TRAVEL_LAST_CHECK_KEY = 'prayerTimes.travelLastCheck.v2';
const NOTIFICATION_SETTINGS_KEY = 'prayerTimes.notificationSettings';
const CUMA_SILENCE_OFFERED_KEY = 'prayerTimes.cumaSilenceOffered';

/** Travel mode looks at the location at most this often... */
export const TRAVEL_CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** ...and only looks the place up again after moving this far, so the geocoder is rarely called. */
const TRAVEL_MIN_DISTANCE_KM = 10;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;

/** The saved location, or İstanbul when none is saved (or it is no longer in the list). */
export const findPrayerLocation = (id?: string): PrayerLocation =>
    PRAYER_LOCATIONS.find(l => l.id === id) ?? PRAYER_LOCATIONS.find(l => l.id === DEFAULT_PRAYER_LOCATION_ID)!;

const memoryCache = new Map<string, PrayerTime[]>();

const rowYear = (row?: PrayerTime) => Number(row?.miladi.match(/\d{4}/)?.[0]);

/** Each year has its own folder on the server; 2025_ezan, the only one older app versions read, holds the running year */
const yearFolders = (year: number) => (year > 2026 ? [`${year}_ezan`, '2025_ezan'] : ['2025_ezan']);

const downloadYear = async (location: PrayerLocation, folder: string): Promise<PrayerTime[]> => {
    const baseUrl = Platform.OS === 'web' ? '' : 'https://kuran360.com';
    const response = await fetch(`${baseUrl}/${folder}/${location.fileName}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
};

const downloadTimes = async (location: PrayerLocation, now: Date): Promise<PrayerTime[]> => {
    const year = now.getFullYear();
    const [folder, fallback] = yearFolders(year);
    const times = await downloadYear(location, folder)
        .catch(error => { if (!fallback) throw error; return downloadYear(location, fallback); });
    if (now.getMonth() !== 11 || dataYear(times) !== year) return times;
    // In December next year's times come along, so the new year also starts right without a connection
    const next = await downloadYear(location, yearFolders(year + 1)[0]).catch(() => []);
    return rowYear(next[0]) === year + 1 ? [...times, ...next] : times;
};

/** Without the rows of a finished year, once the following year's are there too */
const fromThisYear = (times: PrayerTime[]) => {
    const current = times.filter(row => rowYear(row) >= new Date().getFullYear());
    return current.length > 0 ? current : times;
};

/** The location's times for the year (and in December the next one); falls back to the last downloaded copy when offline. */
export const fetchPrayerTimes = async (location: PrayerLocation): Promise<PrayerTime[]> => {
    // A copy of another year is fetched again: the app can stay in memory over New Year
    const cached = memoryCache.get(location.fileName);
    if (cached && dataYear(cached) === new Date().getFullYear()) return cached;
    const cacheKey = CACHE_PREFIX + location.fileName;
    const keep = (times: PrayerTime[]) => {
        memoryCache.set(location.fileName, times);
        learnHijriMonths(times);
        return times;
    };
    try {
        const data = await downloadTimes(location, new Date());
        AsyncStorage.setItem(cacheKey, JSON.stringify(data)).catch(() => { });
        return keep(data);
    } catch (error) {
        const stored = await AsyncStorage.getItem(cacheKey);
        if (!stored) throw error;
        return keep(fromThisYear(JSON.parse(stored)));
    }
};

/** How many days past either end of the data's year are approximated */
const APPROXIMATE_DAYS = 31;

/** The data's (first) calendar year, read from the Gregorian date text ("03 Ekim 2026 Cumartesi"). */
export const dataYear = (times: PrayerTime[]) => rowYear(times[0]);

/** Teaches the Hijri calendar Diyanet's month starts from the Hijri date of each day */
const learnHijriMonths = (times: PrayerTime[]) => {
    if (!dataYear(times)) return;
    learnMonthStarts(times.map(day => ({ date: new Date(rowYear(day), 0, day.date_index), hicri: day.hicri })));
};

const dayOfYear = (date: Date) =>
    Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000);

/**
 * The data's row for `date`. The first days of the following year (and the last ones of the previous
 * year) are approximated until that year's data loads: the times of the same calendar date, which move
 * by a minute or two from year to year, with the Hijri date computed.
 */
export const findPrayerDay = (times: PrayerTime[], date: Date): PrayerTime | undefined => {
    const exactIndex = dayOfYear(date);
    const exact = times.find(row => row.date_index === exactIndex && rowYear(row) === date.getFullYear());
    if (exact) return exact;
    const year = dataYear(times);
    const offset = date.getFullYear() - year;
    const sameDate = offset === 0 ? date : new Date(year, date.getMonth(), date.getDate());
    const index = dayOfYear(sameDate);
    const row = times.find(pt => pt.date_index === index);
    if (offset === 0) return row;
    const nearNewYear = (offset === 1 && dayOfYear(date) <= APPROXIMATE_DAYS)
        || (offset === -1 && date.getMonth() === 11);
    return row && nearNewYear ? { ...row, hicri: diyanetHijriText(date) } : undefined;
};

const addDays = (date: Date, days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
};

/** `hhmm` ("05:09") on the day of `date`. */
const atTime = (date: Date, hhmm: string) => {
    const [hours, minutes] = hhmm.split(':').map(Number);
    const d = new Date(date);
    d.setHours(hours, minutes, 0, 0);
    return d;
};

export interface PrayerStatus {
    today: PrayerTime;
    /** Index in PRAYER_KEYS of the prayer whose time it is now (yatsı until imsak) */
    currentIndex: number;
    nextIndex: number;
    currentAt: Date;
    nextAt: Date;
}

export const getPrayerStatus = (times: PrayerTime[], now = new Date()): PrayerStatus | null => {
    const today = findPrayerDay(times, now);
    if (!today) return null;
    const todayTimes = PRAYER_KEYS.map(key => atTime(now, today[key]));
    const next = todayTimes.findIndex(time => time > now);

    if (next > 0) {
        return { today, currentIndex: next - 1, nextIndex: next, currentAt: todayTimes[next - 1], nextAt: todayTimes[next] };
    }
    if (next === 0) {
        // Before imsak: still the previous night's yatsı
        const yesterday = addDays(now, -1);
        const yatsi = (findPrayerDay(times, yesterday) ?? today).yatsi;
        return { today, currentIndex: PRAYER_KEYS.length - 1, nextIndex: 0, currentAt: atTime(yesterday, yatsi), nextAt: todayTimes[0] };
    }
    // After yatsı: counting down to tomorrow's imsak
    const tomorrow = addDays(now, 1);
    const imsak = (findPrayerDay(times, tomorrow) ?? today).imsak;
    return {
        today,
        currentIndex: PRAYER_KEYS.length - 1,
        nextIndex: 0,
        currentAt: todayTimes[PRAYER_KEYS.length - 1],
        nextAt: atTime(tomorrow, imsak),
    };
};

/** "02:15:07" */
export const formatCountdown = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
};

/** The Gregorian date in the app language ("3 Ekim 2026 Cumartesi"); the data's own text is always Turkish. */
export const formatPrayerDate = (date: Date, language: string) =>
    date.toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });

// --- Matching a geocoded address to a location ---

const TURKISH_FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

/**
 * Compares place names regardless of Turkish letters, case and punctuation: the location list is
 * ASCII ("Istanbul", "Karadeniz-eregli") while geocoders answer "İstanbul", "Karadeniz Ereğli".
 */
const foldName = (name: string) =>
    name
        .toLocaleLowerCase('tr')
        .replace(/[çğıöşüâîû]/g, c => TURKISH_FOLD[c])
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]/g, '');

/** District names repeated in other provinces carry a letter suffix in the list ("Edremit-v" is Van's). */
const districtKey = (name: string) => foldName(name.replace(/-[a-z]$/i, ''));

interface GeocodedPlace {
    countryCode?: string | null;
    /** Names that may be the province, most likely first */
    provinces: (string | null | undefined)[];
    /** Names that may be the district, most likely first */
    districts: (string | null | undefined)[];
}

/** The province from the address, then its district if it is in the list, else the province center. */
export const matchPrayerLocation = (place: GeocodedPlace): PrayerLocation | null => {
    if (place.countryCode && place.countryCode.toUpperCase() !== 'TR') return null;
    const provinceTerms = place.provinces.filter(Boolean).map(name => foldName(name!));
    const districtTerms = place.districts.filter(Boolean).map(name => foldName(name!));

    const province = provinceTerms.find(term => PRAYER_LOCATIONS.some(l => foldName(l.cityName) === term));
    if (province) {
        const inProvince = PRAYER_LOCATIONS.filter(l => foldName(l.cityName) === province);
        for (const term of districtTerms) {
            const district = inProvince.find(l => l.districtName && districtKey(l.districtName) === term);
            if (district) return district;
        }
        return inProvince.find(l => !l.districtName) ?? inProvince[0];
    }
    // Province not recognized: accept a district name only when no other province has it
    for (const term of districtTerms) {
        const matches = PRAYER_LOCATIONS.filter(l => l.districtName && districtKey(l.districtName) === term);
        if (matches.length === 1) return matches[0];
    }
    return null;
};

/** The device geocoder (Android/iOS), or OpenStreetMap Nominatim where there is none (web) or it fails. */
const reverseGeocode = async (coords: { latitude: number; longitude: number }): Promise<GeocodedPlace | null> => {
    try {
        const [address] = await Location.reverseGeocodeAsync(coords);
        if (address && (address.region || address.subregion || address.city)) {
            return {
                countryCode: address.isoCountryCode,
                provinces: [address.region, address.city, address.subregion],
                districts: [address.subregion, address.city, address.district],
            };
        }
    } catch (error) {
        console.warn('Device geocoder failed, using Nominatim:', error);
    }
    // Nominatim's usage policy asks for an identifying User-Agent (browsers send their own and a Referer instead)
    const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&addressdetails=1`,
        { headers: { 'Accept-Language': 'tr', ...(Platform.OS !== 'web' && { 'User-Agent': 'Kuran360/1.0 (https://kuran360.com)' }) } },
    );
    const data = await response.json();
    const a = data?.address;
    if (!a) return null;
    return {
        countryCode: a.country_code,
        provinces: [a.province, a.state, a.city],
        districts: [a.town, a.county, a.city_district, a.district, a.municipality, a.city, a.suburb, a.village],
    };
};

export type DetectResult =
    | { status: 'found'; location: PrayerLocation; coords: { latitude: number; longitude: number } }
    | { status: 'denied' }
    | { status: 'notFound' };

/**
 * The device's position: the cached fix only when it is a few minutes old, else a fresh one. An older
 * cached fix can be from the city the user has just left and switch the location back there.
 */
const getRecentPosition = async () =>
    (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS, requiredAccuracy: 5000 }).catch(() => null)) ??
    (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), POSITION_TIMEOUT_MS));

/** Finds the location for the device's position; asks for location permission unless `silent`. */
export const detectPrayerLocation = async (silent = false): Promise<DetectResult> => {
    const permission = silent ? await Location.getForegroundPermissionsAsync() : await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
    const position = await getRecentPosition();
    const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    const place = await reverseGeocode(coords);
    const location = place && matchPrayerLocation(place);
    if (!location) return { status: 'notFound' };
    await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...coords, at: Date.now(), id: location.id }));
    return { status: 'found', location, coords };
};

// --- Travel mode: follow the device's location while the app is used ---

/** On unless turned off: without location permission the check does nothing anyway */
export const isTravelModeOn = async () => (await AsyncStorage.getItem(TRAVEL_MODE_KEY)) !== '0';

export const setTravelMode = (on: boolean) => AsyncStorage.setItem(TRAVEL_MODE_KEY, on ? '1' : '0');

/**
 * With travel mode on, returns the location to switch to when the device is now somewhere else
 * than `currentId`. Runs at most once an hour, never asks for permission, and only geocodes after
 * moving more than TRAVEL_MIN_DISTANCE_KM from the last place it looked up.
 */
export const checkTravelLocation = async (currentId: string | undefined): Promise<PrayerLocation | null> => {
    if (!(await isTravelModeOn())) return null;
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const stored = await AsyncStorage.getItem(TRAVEL_LAST_CHECK_KEY);
    const last: { latitude: number; longitude: number; at: number; id: string } | null = stored ? JSON.parse(stored) : null;
    if (last && Date.now() - last.at < TRAVEL_CHECK_INTERVAL_MS) return null;

    const position = await getRecentPosition();
    const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    if (last && last.id === currentId && getDistanceKm(last, coords) < TRAVEL_MIN_DISTANCE_KM) {
        await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...last, at: Date.now() }));
        return null;
    }
    const result = await detectPrayerLocation(true);
    if (result.status !== 'found') {
        // Abroad or not in the list: keep the current location and try again next hour
        await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...coords, at: Date.now(), id: currentId }));
        return null;
    }
    return result.location.id !== currentId ? result.location : null;
};

// --- Notifications (Android, iOS and the desktop app): alerts at prayer times and, on Android, the ongoing countdown ---

export const isPrayerNotificationSupported = () => PrayerNotification !== null;

/** Home screen widgets come from the phones' module only */
export const areWidgetsSupported = () => Platform.OS !== 'web' && PrayerNotification !== null;

export interface PrayerAlertSetting {
    /** Notify when the prayer's time begins */
    atTime: boolean;
    /** Also notify this many minutes before (0 = no) */
    before: number;
    /** 'default', 'vibrate', 'silent' or the name of a sound in the library */
    sound: string;
}

// A computer doesn't vibrate
export const BUILT_IN_SOUNDS = Platform.OS === 'web' ? ['default', 'silent'] : ['default', 'vibrate', 'silent'];

/** The morning alarm's sound: the system's alarm sound, or one of "Seslerim" */
export const ALARM_DEFAULT_SOUND = 'alarm';

/** The morning alarm (Android): a real alarm for the dawn prayer, set relative to imsak or güneş */
export interface MorningAlarmSettings {
    enabled: boolean;
    /** Rings `offset` minutes after imsak, or `offset` minutes before güneş */
    anchor: 'imsak' | 'gunes';
    offset: number;
    /** ALARM_DEFAULT_SOUND or the name of a sound in the library */
    sound: string;
    vibrate: boolean;
    /** Minutes "Ertele" snoozes it for */
    snooze: number;
}

/** Minutes after imsak / before güneş the morning alarm can ring at */
export const MORNING_ALARM_OFFSETS: Record<MorningAlarmSettings['anchor'], number[]> = {
    imsak: [0, 10, 15, 20, 30, 45, 60],
    gunes: [15, 20, 30, 45, 60],
};
export const MORNING_ALARM_SNOOZE_OPTIONS = [5, 10, 15];

/** "HH:mm" the morning alarm rings at on a day with these imsak and güneş times */
export const morningAlarmTime = (alarm: MorningAlarmSettings, day: { imsak: string; gunes: string }) => {
    const [hours, minutes] = (alarm.anchor === 'imsak' ? day.imsak : day.gunes).split(':').map(Number);
    const total = (((hours * 60 + minutes + (alarm.anchor === 'imsak' ? alarm.offset : -alarm.offset)) % 1440) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * Looks of the ongoing notification (OngoingStyle in PrayerNotifier.kt): one line; the countdown with the times
 * when expanded; the same with the times collapsed too; a gilded rule and frame; a gilded countdown and pill.
 */
export const ONGOING_NOTIFICATION_STYLES = ['line', 'simple', 'simpleTimes', 'classic', 'gold'] as const;
export type OngoingNotificationStyle = (typeof ONGOING_NOTIFICATION_STYLES)[number];

export interface PrayerNotificationSettings {
    /** The ongoing notification with the countdown to the next prayer */
    ongoing: boolean;
    /** How the ongoing notification looks */
    ongoingStyle: OngoingNotificationStyle;
    /** One per prayer, in PRAYER_KEYS order */
    alerts: PrayerAlertSetting[];
    /** Friday reminder before öğle (Cuma namazı); Android: the phone on vibrate from öğle for `silenceMinutes` */
    cuma: { enabled: boolean; before: number; silence: boolean; silenceMinutes: number };
    /** "Kıldım" / "Kılmadım" buttons; prayers answered "Kılmadım" go on the kaza list and are reminded the next day */
    kaza: { enabled: boolean };
    /** Sahur (`sahurBefore` minutes before imsak, 0 = off) and iftar alerts: automatic in Ramadan, every day in fasting mode */
    fasting: { ramadan: boolean; mode: boolean; sahurBefore: number };
    /** The user's own sounds ("Seslerim"), to choose from for each prayer; `label` is the original file name */
    sounds: { name: string; label: string }[];
    /** Reminders for kandil nights, bayrams and other blessed days (see SPECIAL_DAYS) */
    specialDays: SpecialDayReminderSettings;
    /** Android: the alert when a prayer time begins also shows full screen, over the lock screen */
    fullScreen: boolean;
    /** Android: the morning alarm for the dawn prayer */
    morningAlarm: MorningAlarmSettings;
}

/** Choices for the reminder before a prayer time, in minutes (0 = none) */
export const ALERT_BEFORE_OPTIONS = [0, 5, 10, 15, 30, 45, 60];
export const CUMA_BEFORE_OPTIONS = [15, 30, 45, 60, 90, 120];
export const CUMA_SILENCE_OPTIONS = [30, 45, 60, 75, 90];
export const SAHUR_BEFORE_OPTIONS = [0, 15, 30, 45, 60, 90];

/**
 * Kerahat windows in minutes, from Diyanet's fatwa on mekruh times: about 40–50 minutes after
 * sunrise, about 10 minutes before öğle (istiva) and 40–50 minutes before sunset.
 */
const KERAHAT = { afterSunrise: 45, beforeOgle: 10, beforeAksam: 45 };

const DEFAULT_NOTIFICATION_SETTINGS: PrayerNotificationSettings = {
    ongoing: false,
    ongoingStyle: 'simple',
    alerts: PRAYER_KEYS.map(() => ({ atTime: false, before: 0, sound: 'default' })),
    cuma: { enabled: true, before: 60, silence: false, silenceMinutes: 60 },
    kaza: { enabled: false },
    fasting: { ramadan: true, mode: false, sahurBefore: 45 },
    sounds: [],
    // On like the Cuma and Ramadan reminders: a handful of notifications a year; the less common blessed days are opt-in
    specialDays: { enabled: true, categories: { kandil: true, bayram: true, blessed: true }, leadDays: 1 },
    fullScreen: false,
    morningAlarm: { enabled: false, anchor: 'imsak', offset: 15, sound: ALARM_DEFAULT_SOUND, vibrate: true, snooze: 10 },
};

/** Kept on the device, not in the synced settings: notifications belong to the phone they ring on. */
export const getNotificationSettings = async (): Promise<PrayerNotificationSettings> => {
    const stored = await AsyncStorage.getItem(NOTIFICATION_SETTINGS_KEY);
    if (!stored) return DEFAULT_NOTIFICATION_SETTINGS;
    const parsed = JSON.parse(stored) as Partial<PrayerNotificationSettings> & { collapsedTimes?: boolean };
    const defaults = DEFAULT_NOTIFICATION_SETTINGS;
    // Before the styles there was only "show times when collapsed"
    const { collapsedTimes, ...rest } = parsed;
    const ongoingStyle = ONGOING_NOTIFICATION_STYLES.includes(parsed.ongoingStyle as OngoingNotificationStyle)
        ? parsed.ongoingStyle!
        : collapsedTimes ? 'simpleTimes' : defaults.ongoingStyle;
    const specialDaysOn = parsed.specialDays?.enabled ?? defaults.specialDays.enabled;
    return {
        ...defaults,
        ...rest,
        ongoingStyle,
        alerts: PRAYER_KEYS.map((_, i) => ({ ...defaults.alerts[i], ...parsed.alerts?.[i] })),
        cuma: { ...defaults.cuma, ...parsed.cuma },
        kaza: { ...defaults.kaza, ...parsed.kaza },
        fasting: { ...defaults.fasting, ...parsed.fasting },
        morningAlarm: { ...defaults.morningAlarm, ...parsed.morningAlarm },
        specialDays: {
            ...defaults.specialDays,
            ...parsed.specialDays,
            // One switch covers every category; settings saved with separate switches follow it
            categories: { kandil: specialDaysOn, bayram: specialDaysOn, blessed: specialDaysOn },
        },
    };
};

export const saveNotificationSettings = (settings: PrayerNotificationSettings) =>
    AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(settings));

/** Android: whether to offer Cuma silence, once, on a Friday, to someone who hasn't turned it on */
export const shouldOfferCumaSilence = async () => {
    if (Platform.OS !== 'android' || !HAS_VC56_NATIVE || !PrayerNotification || isViewAsActive() || new Date().getDay() !== 5) return false;
    if (await AsyncStorage.getItem(CUMA_SILENCE_OFFERED_KEY)) return false;
    return !(await getNotificationSettings()).cuma.silence;
};

export const markCumaSilenceOffered = () => AsyncStorage.setItem(CUMA_SILENCE_OFFERED_KEY, '1');

export const enableCumaSilence = async () => {
    const settings = await getNotificationSettings();
    await saveNotificationSettings({ ...settings, cuma: { ...settings.cuma, silence: true } });
};

export const hasAnyNotification = (settings: PrayerNotificationSettings) =>
    settings.ongoing ||
    settings.alerts.some(alert => alert.atTime || alert.before > 0) ||
    settings.cuma.enabled ||
    (settings.cuma.silence && Platform.OS === 'android') ||
    settings.kaza.enabled ||
    settings.fasting.ramadan ||
    settings.fasting.mode ||
    settings.morningAlarm.enabled ||
    (settings.specialDays.enabled && Object.values(settings.specialDays.categories).some(Boolean));

/** The switches that make the app post a notification, for asking permission when one is turned on */
const postingSwitches = (settings: PrayerNotificationSettings) => [
    settings.ongoing,
    ...settings.alerts.flatMap(alert => [alert.atTime, alert.before > 0]),
    settings.cuma.enabled,
    settings.kaza.enabled,
    settings.fasting.ramadan,
    settings.fasting.mode,
    settings.morningAlarm.enabled,
    settings.specialDays.enabled,
];

export const turnsOnNotification = (before: PrayerNotificationSettings, after: PrayerNotificationSettings) => {
    const was = postingSwitches(before);
    return postingSwitches(after).some((on, i) => on && !was[i]);
};

export const formatLocationName = (location: { cityName: string; districtName?: string | null }) =>
    location.districtName ? `${location.cityName}, ${location.districtName}` : location.cityName;

const isoDate = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * The times part of the native config, from yesterday on: what both the notifications and the widgets need.
 * In fasting mode every day is a fasting day, whose countdown to imsak and akşam reads sahur and iftar.
 */
const buildTimesData = (location: PrayerLocation, times: PrayerTime[], t: TFunction, fastingMode: boolean): PrayerWidgetData => {
    const year = dataYear(times);
    const yesterday = addDays(new Date(), -1);
    const firstDate = isoDate(yesterday);
    // On into January, so alerts and widgets carry on over New Year until the app is opened again;
    // December before it is for next year's data being published early
    const dates = [
        ...Array.from({ length: APPROXIMATE_DAYS }, (_, i) => new Date(year - 1, 11, i + 1)),
        ...times.filter(day => rowYear(day) === year).map(day => new Date(year, 0, day.date_index)),
        ...Array.from({ length: APPROXIMATE_DAYS }, (_, i) => new Date(year + 1, 0, i + 1)),
    ];
    const days = dates
        .filter(date => isoDate(date) >= firstDate)
        .flatMap(date => {
            const day = findPrayerDay(times, date);
            if (!day) return [];
            return [{
                date: isoDate(date),
                times: PRAYER_KEYS.map(key => day[key]),
                // Only the Hijri date: the phone already shows the Gregorian one
                info: day.hicri,
                ramadan: isRamadanDay(day.hicri),
                fasting: isFastingDay(day.hicri, fastingMode),
            }];
        });
    return {
        location: formatLocationName(location),
        labels: PRAYER_KEYS.map(key => t(`prayerTimesScreen.prayers.${key}`)),
        untilFormat: t('prayerNotifications.ongoingUntil', { label: '%s' }),
        fastingUntil: {
            sahur: t('prayerTimesScreen.untilSahur'),
            iftar: t('prayerTimesScreen.untilIftar'),
            sahurShort: t('prayerNotifications.untilShortFasting.sahur'),
            iftarShort: t('prayerNotifications.untilShortFasting.iftar'),
        },
        days,
    };
};

/** "HH:mm" akşam of a Gregorian day; the data covers one year, and maghrib moves by less than a minute from year to year, so other years use the same date. */
const maghribOf = (times: PrayerTime[]) => (day: Date) => {
    const sameDate = new Date(dataYear(times), day.getMonth(), day.getDate());
    return times.find(pt => pt.date_index === dayOfYear(sameDate))?.aksam;
};

/** The text of a planned reminder: the day's name and a short line, or how soon it comes when sent ahead */
const specialDayReminderTexts = (reminder: PlannedReminder, t: TFunction, language: string) => {
    const { id, night } = reminder.def;
    const title = t(`specialDays.names.${id}`);
    if (reminder.daysBefore === 0) return { title, text: t(`specialDays.texts.${id}`) };
    const when = reminder.daysBefore === 1 ? t('specialDays.early.tomorrow') : t('specialDays.early.inDays', { count: reminder.daysBefore });
    if (night) return { title, text: t('specialDays.early.night', { when }) };
    const date = reminder.date.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' });
    return { title, text: t('specialDays.early.day', { when, date }) };
};

/** Reminders for the coming year of kandil nights and blessed days, with their texts. */
const buildSpecialDayReminders = (times: PrayerTime[], settings: PrayerNotificationSettings, t: TFunction, language: string) =>
    planSpecialDayReminders(new Date(), settings.specialDays, maghribOf(times)).map(reminder => ({
        at: reminder.at.getTime(),
        ...specialDayReminderTexts(reminder, t, language),
    }));

const buildNotificationConfig = (
    timesData: PrayerWidgetData,
    t: TFunction,
    settings: PrayerNotificationSettings,
    reminders: PrayerNotificationConfig['reminders'],
): PrayerNotificationConfig => {
    const label = (key: string, values?: Record<string, string>) => t(`prayerNotifications.texts.${key}`, values);
    return {
        ...timesData,
        ongoing: settings.ongoing,
        ongoingStyle: settings.ongoingStyle,
        untilShort: PRAYER_KEYS.map(key => t(`prayerNotifications.untilShort.${key}`)),
        // A sound removed from the library falls back to the default
        alerts: settings.alerts.map(alert => ({
            ...alert,
            sound: BUILT_IN_SOUNDS.includes(alert.sound) || settings.sounds.some(sound => sound.name === alert.sound) ? alert.sound : 'default',
        })),
        cuma: {
            enabled: settings.cuma.enabled,
            before: settings.cuma.before,
            silence: settings.cuma.silence && Platform.OS === 'android' ? settings.cuma.silenceMinutes : 0,
        },
        kaza: settings.kaza,
        // Fasting always comes with the iftar alert
        fasting: { ...settings.fasting, iftar: true },
        kerahat: KERAHAT,
        reminders,
        fullScreen: settings.fullScreen,
        // A sound removed from the library falls back to the system's alarm sound
        morningAlarm: {
            ...settings.morningAlarm,
            sound: settings.sounds.some(sound => sound.name === settings.morningAlarm.sound) ? settings.morningAlarm.sound : ALARM_DEFAULT_SOUND,
        },
        texts: {
            alertAt: label('alertAt', { label: '%1' }),
            alertBefore: label('alertBefore', { label: '%1', minutes: '%2' }),
            cuma: label('cuma', { minutes: '%2' }),
            kaza: label('kaza', { label: '%1' }),
            sahur: label('sahur', { minutes: '%2' }),
            iftar: label('iftar'),
            prayed: label('prayed'),
            notPrayed: label('notPrayed'),
            madeUp: label('madeUp'),
            fasted: label('fasted'),
            notFasted: label('notFasted'),
            kerahat: label('kerahat'),
            kazaLabels: PRAYER_KEYS.map(key => t(`prayerNotifications.kazaLabels.${key}`)),
            alarmTitle: label('alarmTitle'),
            snooze: label('snooze', { minutes: '%2' }),
            dismiss: label('dismiss'),
        },
    };
};

/**
 * Sends `location`'s times to the home screen widgets, and applies the saved notification settings:
 * schedules and shows what is on, removes what is off.
 */
export const syncPrayerNotifications = async (location: PrayerLocation, t: TFunction, language: string) => {
    // The device's notifications belong to its owner, not to a user the admin is viewing as
    if (isViewAsActive()) return;
    if (!PrayerNotification) return;
    const settings = await getNotificationSettings();
    const times = await fetchPrayerTimes(location);
    const timesData = buildTimesData(location, times, t, settings.fasting.mode);
    await PrayerNotification.setWidgetData(JSON.stringify(timesData));
    if (!hasAnyNotification(settings)) {
        await PrayerNotification.stop();
        return;
    }
    await PrayerNotification.start(JSON.stringify(buildNotificationConfig(timesData, t, settings, buildSpecialDayReminders(times, settings, t, language))));
};

/** The ongoing countdown: a notification on Android, a Live Activity (lock screen, Dynamic Island) on iOS. */
export const isOngoingNotificationSupported = () => (Platform.OS === 'android' || Platform.OS === 'ios') && PrayerNotification !== null;

/** iOS and Android 13+ ask before an app may post notifications. */
export const requestNotificationPermission = async () => {
    if (Platform.OS === 'ios') return (await PrayerNotification?.requestPermission?.()) ?? false;
    if (Platform.OS !== 'android' || Platform.Version < 33) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
};

/** Lets the user pick an audio file and adds it to the sound library; null when cancelled. */
export const importAlertSound = async (): Promise<{ name: string; label: string } | null> => {
    if (!PrayerNotification) return null;
    const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: false });
    const file = result.assets?.[0];
    if (result.canceled || !file) return null;
    const extension = file.name.includes('.') ? file.name.split('.').pop()! : 'mp3';
    const name = await PrayerNotification.importSound(file.uri, extension);
    return { name, label: file.name };
};

/**
 * Local file of a sound in the library, for playing a preview: importSound copies them to filesDir/prayer_sounds
 * on Android and to Library/Sounds (the only folder iOS plays notification sounds from) on iOS.
 */
export const alertSoundUri = (name: string) => {
    if (Platform.OS === 'web') return desktopSoundUrl(name);
    return Platform.OS === 'ios'
        ? `${FileSystem.documentDirectory?.replace(/Documents\/$/, '')}Library/Sounds/${name}`
        : `${FileSystem.documentDirectory}prayer_sounds/${name}`;
};

export const deleteAlertSound = (name: string) => PrayerNotification?.deleteSound(name);

/** The kaza list, as { date: "yyyy-MM-dd", index } in PRAYER_KEYS order */
export const getMissedPrayers = () =>
    (PrayerNotification?.getMissedPrayers() ?? []).map(entry => {
        const [date, index] = entry.split(':');
        return { date, index: Number(index) };
    });

/** Whether a prayer ("yyyy-MM-dd:index") was answered on its notification, either way (older native builds only know the missed ones) */
export const isPrayerAnswered = (id: string) =>
    (PrayerNotification?.getAnsweredPrayers?.() ?? PrayerNotification?.getMissedPrayers() ?? []).includes(id);

/** Answers the prayer's notification with "Kıldım" (optional: older native builds lack it) */
export const answerPrayed = (id: string) => {
    const [date, index] = id.split(':');
    PrayerNotification?.markPrayed?.(date, Number(index));
};

/** Answers to the fasting question on the iftar alert not taken into the fasting log yet (optional: older native builds lack it) */
export const getFastAnswers = () =>
    (PrayerNotification?.getFastAnswers?.() ?? []).map(entry => {
        const [date, fasted] = entry.split(':');
        return { entry, date, fasted: fasted === '1' };
    });

export const clearFastAnswers = (entries: string[]) => PrayerNotification?.clearFastAnswers?.(entries);

/** Takes a prayer off the notification kaza list, so it is no longer reminded */
export const makeUpMissedPrayer = (date: string, index: number) => PrayerNotification?.makeUpPrayer(date, index);

export const hasNotificationPermission = async () => {
    if (Platform.OS === 'ios') return (await PrayerNotification?.hasPermission?.()) ?? false;
    return Platform.OS !== 'android' || Platform.Version < 33 || PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
};

export const canScheduleExactAlarms = () => PrayerNotification?.canScheduleExactAlarms() ?? true;

export const openExactAlarmSettings = () => PrayerNotification?.openExactAlarmSettings();

/** Android 14+ lets the user turn off full-screen notifications, which the full-screen alert and the morning alarm need */
export const canUseFullScreenIntent = () => PrayerNotification?.canUseFullScreenIntent?.() ?? true;

export const openFullScreenIntentSettings = () => PrayerNotification?.openFullScreenIntentSettings?.();
