import { PermissionsAndroid, Platform } from 'react-native';
import { isViewAsActive } from '@/services/viewAsMode';
import * as Location from 'expo-location';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TFunction } from 'i18next';
import i18n from '@/i18n';
import { PrayerTime, WorldPlace } from '@/types';
import { HAS_INSTANTS_NATIVE, HAS_VC56_NATIVE } from '@/constants/nativeFeatures';
import locations from '@/data/locations.json';
import { PrayerMethodId } from '@/data/prayerMethods';
import { getDistanceKm } from '@/utils/qibla';
import { PlannedReminder, SpecialDayReminderSettings, planSpecialDayReminders, withTime } from '@/utils/specialDayReminders';
import { LAST_MONTH_START } from '@/utils/hijriCalendar';
import { formatLocationName } from '@/utils/placeNames';
import { AsrFactor, PrayerPlace } from '@/utils/prayerCalc';
import { FALLBACK_METHODS, methodProblem } from '@/utils/methodChoice';
import { dayNumber, placeInstant, placeNow } from '@/utils/placeTime';
import { Calculation, prayerRows, recordDays } from '@/utils/prayerRows';
import { readStored } from '@/utils/readStored';
import { isFastingDay, isRamadanDay } from '@/utils/fasting';
import { POSITION_TIMEOUT_MS, withTimeout } from '@/services/places';
import { loadCities, nearestCity } from '@/services/worldCities';
import { desktopSoundUrl } from '@/services/desktopPrayerNotification';
import { PrayerNotification, PrayerNotificationConfig, PrayerWidgetData } from '../../modules/prayer-notification';

/** Prayer times: calculated once for the chosen place and kept on the device; everything else reads that record. */

export interface PrayerLocation extends PrayerPlace {
    id: string;
    cityName: string;
    /** Abroad the region, when the country has another city of the name */
    districtName: string | null;
    /** The chosen way to calculate; Diyanet's without one */
    method?: PrayerMethodId;
    asrFactor?: AsrFactor | null;
}

/** The places in Türkiye, which are always on the device */
export const PRAYER_LOCATIONS: PrayerLocation[] = locations.map(({ id, cityName, districtName, lat, lng, height, town }) =>
    ({ id, cityName, districtName, lat, lng, height, town, country: 'TR', zone: 'Europe/Istanbul' }));
export const DEFAULT_PRAYER_LOCATION_ID = '9541'; // İstanbul

export const PRAYER_KEYS = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'] as const;
const AKSAM = PRAYER_KEYS.indexOf('aksam');
const YATSI = PRAYER_KEYS.indexOf('yatsi');

const RECORD_KEY = 'prayerTimes.record';
/** The yearly tables that app versions until January 2027 downloaded */
const DOWNLOADS_PREFIX = 'prayerTimes.file.';
const TRAVEL_MODE_KEY = 'prayerTimes.travelMode';
// v2: Yozgat and Zonguldak centres were added, so the place is looked up again instead of keeping a district picked for them
/** FOLLOW_ABROAD, or the countries the user was asked about and stayed with their place in Türkiye ("DE,FR") */
const TRAVEL_ABROAD_KEY = 'prayerTimes.travelAbroad';
const FOLLOW_ABROAD = '*';
const TRAVEL_LAST_CHECK_KEY = 'prayerTimes.travelLastCheck.v2';
const NOTIFICATION_SETTINGS_KEY = 'prayerTimes.notificationSettings';
const CUMA_SILENCE_OFFERED_KEY = 'prayerTimes.cumaSilenceOffered';

/** Travel mode looks at the location at most this often... */
export const TRAVEL_CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** ...and only looks the place up again after moving this far, so the geocoder is rarely called. */
const TRAVEL_MIN_DISTANCE_KM = 10;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;

/** The saved location in Türkiye, or İstanbul when none is saved (or it is no longer in the list). */
export const findPrayerLocation = (id?: string): PrayerLocation =>
    PRAYER_LOCATIONS.find(l => l.id === id) ?? PRAYER_LOCATIONS.find(l => l.id === DEFAULT_PRAYER_LOCATION_ID)!;

export const worldLocation = ({ name, region, country, lat, lng, height, zone }: Omit<WorldPlace, 'instead'>): PrayerLocation => ({
    id: `${country}:${lat}:${lng}`, cityName: name, districtName: region, country, lat, lng, height, zone,
});

/** Raised when the calculation changes, so that records made before it are made again */
const CALCULATION_VERSION = 1;

/** All that a record's rows depend on: when any of it changes, the times are calculated again */
interface RecordBasis extends Calculation {
    version: number;
    year: number;
    lastMonthStart: string;
}

interface PrayerRecord {
    basis: RecordBasis;
    /** The one the rows are by: the chosen one, unless it doesn't have all six times there every day */
    method: PrayerMethodId;
    /** From the last day of the year before `basis.year` to the end of the January after the next one: always 13 months ahead */
    rows: PrayerTime[];
}

const sameBasis = (a: RecordBasis, b: RecordBasis) => JSON.stringify(a) === JSON.stringify(b);

const calculateRecord = (basis: RecordBasis): PrayerRecord => {
    for (const method of [basis.method, ...FALLBACK_METHODS]) {
        const rows = prayerRows({ ...basis, method }, ...recordDays(basis.year));
        if (rows) return { basis, method, rows };
    }
    throw new Error(`No method has all prayer times at ${basis.place.lat}, ${basis.place.lng}`);
};

const loadRecord = async (basis: RecordBasis): Promise<PrayerRecord> => {
    const stored = await readStored(RECORD_KEY).catch(() => null) as PrayerRecord | null;
    if (stored && sameBasis(stored.basis, basis)) return stored;
    const record = calculateRecord(basis);
    const store = async () => {
        if (!stored) {
            const downloads = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(DOWNLOADS_PREFIX));
            if (downloads.length > 0) await AsyncStorage.multiRemove(downloads);
        }
        await AsyncStorage.setItem(RECORD_KEY, JSON.stringify(record));
    };
    store().catch(error => console.warn('Prayer times could not be stored:', error));
    return record;
};

let current: { basis: RecordBasis; record: Promise<PrayerRecord> } | undefined;

const recordOf = ({ lat, lng, country, zone, height, town, method = 'diyanet', asrFactor = null }: PrayerLocation) => {
    const basis: RecordBasis = {
        version: CALCULATION_VERSION,
        place: { lat, lng, country, zone, height, town },
        method,
        asrFactor,
        year: placeNow(zone).getFullYear(),
        lastMonthStart: LAST_MONTH_START,
    };
    if (!current || !sameBasis(current.basis, basis)) current = { basis, record: loadRecord(basis) };
    return current.record;
};

/** The location's times by its chosen method, one row a day on its own clock (see shownTime); needs no connection. */
export const fetchPrayerTimes = async (location: PrayerLocation): Promise<PrayerTime[]> => (await recordOf(location)).rows;

/** The method the location's times are by: the chosen one, or Diyanet's where that one can't be used */
export const fetchUsedMethod = async (location: PrayerLocation): Promise<PrayerMethodId> => (await recordOf(location)).method;

/** Index of `date`'s row: the rows follow each other day by day from the first one's ("03 Ekim 2026 Cumartesi") */
const rowIndex = (times: PrayerTime[], date: Date) => {
    const [first] = times;
    const year = Number(first.miladi.match(/\d{4}/)![0]);
    return dayNumber(date) - dayNumber(new Date(year, 0, first.date_index));
};

export const findPrayerDay = (times: PrayerTime[], date: Date): PrayerTime | undefined => times[rowIndex(times, date)];

const addDays = (date: Date, days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
};

export interface PrayerStatus {
    /** The row whose times are running: yesterday's while its yatsı, due after midnight, hasn't come yet */
    today: PrayerTime;
    /** The place's date of that row, and the instants of its six times */
    date: Date;
    times: Date[];
    /** Index in PRAYER_KEYS of the prayer whose time it is now (yatsı until imsak) */
    currentIndex: number;
    nextIndex: number;
    currentAt: Date;
    nextAt: Date;
    /** The same two as the rows have them, see shownTime */
    currentTime: string;
    nextTime: string;
    /** The place's date of the row the current prayer is on */
    currentDate: Date;
    /** The row the next one is on */
    nextDay: PrayerTime;
}

/** The prayer now and the next one at a place whose rows are `times` and whose clock is `zone` */
export const getPrayerStatus = (times: PrayerTime[], now: Date, zone: string): PrayerStatus | null => {
    const placeDate = placeNow(zone, now);
    const today = findPrayerDay(times, placeDate);
    if (!today) return null;
    const entries = [-1, 0, 1].flatMap(offset => {
        const date = addDays(placeDate, offset);
        const row = findPrayerDay(times, date) ?? today;
        return PRAYER_KEYS.map((key, index) => ({ offset, date, row, index, time: row[key], at: placeInstant(zone, date, row[key]) }));
    });
    const following = entries.findIndex(entry => entry.at > now);
    if (following < 1) return null;
    const [running, next] = [entries[following - 1], entries[following]];
    const shown = entries.filter(entry => entry.offset === Math.min(next.offset, 0));
    return {
        today: shown[0].row,
        date: shown[0].date,
        times: shown.map(entry => entry.at),
        currentIndex: running.index,
        nextIndex: next.index,
        currentAt: running.at,
        nextAt: next.at,
        currentTime: running.time,
        nextTime: next.time,
        currentDate: running.date,
        nextDay: next.row,
    };
};

/** What a fast waits for next: iftar or sahur's end (imsak) */
export const nextFastMeal = (times: PrayerTime[], now: Date, zone: string): { kind: 'sahur' | 'iftar'; at: Date; day: PrayerTime } | null => {
    const placeDate = placeNow(zone, now);
    for (const [offset, key] of [[-1, 'aksam'], [0, 'imsak'], [0, 'aksam'], [1, 'imsak']] as const) {
        const date = addDays(placeDate, offset);
        const day = findPrayerDay(times, date);
        const at = day && placeInstant(zone, date, day[key]);
        if (at && at > now) return { kind: key === 'aksam' ? 'iftar' : 'sahur', at, day };
    }
    return null;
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
    /** What to call the place abroad when no city of the list is near */
    name?: string | null;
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
                name: address.city ?? address.subregion ?? address.region,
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
        name: a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? a.state,
    };
};

export type DetectResult =
    | { status: 'found'; location: PrayerLocation; coords: Coords }
    | { status: 'denied' }
    | { status: 'notFound' };

/**
 * The device's position: the cached fix only when it is a few minutes old, else a fresh one. An older
 * cached fix can be from the city the user has just left and switch the location back there.
 */
const getRecentPosition = async () =>
    (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS, requiredAccuracy: 5000 }).catch(() => null)) ??
    (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), POSITION_TIMEOUT_MS));

type Coords = { latitude: number; longitude: number };

/** Further than any place is from its own district's centre, nearer than a namesake abroad ("Güzelyurt" is in Aksaray and in Cyprus) */
const TURKISH_MATCH_KM = 200;
/** Within this the sun is less than a minute and a half off, and the city's name says where it is */
const CITY_NEAR_KM = 25;
/** A download that takes longer goes on, for the next try */
const CITY_LIST_TIMEOUT_MS = 30_000;

/** All of Cyprus and no part of Türkiye: geocoders give the north no country, or a different one from street to street */
const isInCyprus = ({ latitude, longitude }: Coords) => latitude > 34.4 && latitude < 35.75 && longitude > 32.1 && longitude < 34.7;

/**
 * A place abroad: the nearest city of the same country, or the point itself (to a kilometre) far from any. Rejects without
 * the city list: the phone's own time zone may still be that of the country just left.
 */
const locationAbroad = async (coords: Coords, country: string, name: string | null | undefined): Promise<PrayerLocation | null> => {
    const nearest = nearestCity(await withTimeout(loadCities(), CITY_LIST_TIMEOUT_MS), coords, country, i18n.language);
    if (!nearest) return null;
    if (nearest.distance <= CITY_NEAR_KM) return worldLocation(nearest.city);
    if (!name) return null;
    const round = (degrees: number) => Math.round(degrees * 100) / 100;
    const location = worldLocation({ name, region: null, country, lat: round(coords.latitude), lng: round(coords.longitude), height: null, zone: nearest.city.zone });
    return FALLBACK_METHODS.some(method => !methodProblem(location, method)) ? location : null;
};

const locationAt = async (coords: Coords, place: GeocodedPlace): Promise<PrayerLocation | null> => {
    const country = isInCyprus(coords) ? 'CY' : place.countryCode?.toUpperCase();
    if (country && country !== 'TR') return locationAbroad(coords, country, place.name);
    const match = matchPrayerLocation(place);
    return match && getDistanceKm(coords, { latitude: match.lat, longitude: match.lng }) < TURKISH_MATCH_KM ? match : null;
};

/** Finds the location for the device's position; asks for location permission unless `silent`. */
export const detectPrayerLocation = async (silent = false): Promise<DetectResult> => {
    const permission = silent ? await Location.getForegroundPermissionsAsync() : await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
    const position = await getRecentPosition();
    const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    const place = await reverseGeocode(coords);
    const location = place && await locationAt(coords, place);
    if (!location) return { status: 'notFound' };
    await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...coords, at: Date.now(), id: location.id }));
    return { status: 'found', location, coords };
};

// --- Travel mode: follow the device's location while the app is used ---

/** On unless turned off: without location permission the check does nothing anyway */
export const isTravelModeOn = async () => (await AsyncStorage.getItem(TRAVEL_MODE_KEY)) !== '0';

export const setTravelMode = (on: boolean) => AsyncStorage.setItem(TRAVEL_MODE_KEY, on ? '1' : '0');

const leavesTurkiye = (from: PrayerLocation, to: PrayerLocation) => from.country === 'TR' && to.country !== 'TR';

const countriesAskedAbout = async () => (await AsyncStorage.getItem(TRAVEL_ABROAD_KEY) ?? '').split(',');

/** Travel mode leaves a place in Türkiye for one abroad only after the user said yes once */
export const mustAskToFollow = async (from: PrayerLocation, to: PrayerLocation) =>
    leavesTurkiye(from, to) && !(await countriesAskedAbout()).includes(FOLLOW_ABROAD);

/** Counts as a no until followAbroad: the country is not asked about again */
export const markFollowAsked = async (country: string) =>
    AsyncStorage.setItem(TRAVEL_ABROAD_KEY, [...new Set([...await countriesAskedAbout(), country])].filter(Boolean).join(','));

export const followAbroad = () => AsyncStorage.setItem(TRAVEL_ABROAD_KEY, FOLLOW_ABROAD);

/**
 * With travel mode on, returns the location to switch to when the device is now somewhere else
 * than `current`. Runs at most once an hour, never asks for permission, and only geocodes after
 * moving more than TRAVEL_MIN_DISTANCE_KM from the last place it looked up. Rejects without a connection, and the next
 * call tries again.
 */
export const checkTravelLocation = async (current: PrayerLocation): Promise<PrayerLocation | null> => {
    if (!(await isTravelModeOn())) return null;
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const stored = await AsyncStorage.getItem(TRAVEL_LAST_CHECK_KEY);
    const last: { latitude: number; longitude: number; at: number; id: string } | null = stored ? JSON.parse(stored) : null;
    if (last && Date.now() - last.at < TRAVEL_CHECK_INTERVAL_MS) return null;

    const position = await getRecentPosition();
    const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    if (last && last.id === current.id && getDistanceKm(last, coords) < TRAVEL_MIN_DISTANCE_KM) {
        await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...last, at: Date.now() }));
        return null;
    }
    // Near a place abroad there may be a nearer one across the border, or the same one by another name: stay
    const isNear = current.country !== 'TR' && getDistanceKm({ latitude: current.lat, longitude: current.lng }, coords) < TRAVEL_MIN_DISTANCE_KM;
    const result = isNear ? null : await detectPrayerLocation(true);
    const found = result?.status === 'found' ? result.location : null;
    if (!found || (leavesTurkiye(current, found) && (await countriesAskedAbout()).includes(found.country))) {
        // Not in the list, no geocoder, or a country the user said no to: keep the current location and try again next hour
        await AsyncStorage.setItem(TRAVEL_LAST_CHECK_KEY, JSON.stringify({ ...coords, at: Date.now(), id: current.id }));
        return null;
    }
    return found.id !== current.id ? found : null;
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

export { formatLocationName };

/** "2027-01-02" of a local date, the native side's key of a day */
export const isoDate = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Yesterday, for the night until imsak, and 13 months: alerts and widgets carry on over New Year without the app being opened */
const NATIVE_DAYS = 397;

/** A row as native code takes it; null when it can't */
const nativeTimes = (row: PrayerTime, date: Date, { zone, country }: PrayerLocation): { times: string[]; at?: number[] } | null => {
    const own = PRAYER_KEYS.map(key => row[key]);
    const instants = own.map(time => placeInstant(zone, date, time));
    if (HAS_INSTANTS_NATIVE) return { times: own, at: instants.map(Number) };
    // Older builds read them by the phone's clock, and expect a date's imsak to akşam on that date (yatsı may be "24:39")
    const hours = instants.map(at => (dayNumber(at) - dayNumber(date)) * 24 + at.getHours());
    if (hours[0] >= 0 && hours[AKSAM] < 24) {
        return { times: instants.map((at, i) => `${String(hours[i]).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`) };
    }
    // Somebody far away who keeps a place in Türkiye goes on seeing its own clock in the widgets
    return country === 'TR' ? { times: own } : null;
};

export type NotifyProblem = 'tooFar' | 'lateYatsi';

/**
 * What an older build can't do for the chosen place these days; null for nothing.
 * - tooFar: it can neither ring for it nor show it in the widgets, as the phone is so many hours away from the place
 *   abroad that the place's day falls on two of the phone's dates
 * - lateYatsi: yatsı comes after the phone's midnight, where the build starts the next day and may leave its alert out
 */
export const notifyProblem = async (location: PrayerLocation): Promise<NotifyProblem | null> => {
    if (HAS_INSTANTS_NATIVE) return null;
    const times = await fetchPrayerTimes(location);
    const today = placeNow(location.zone);
    const days = [today, addDays(today, 1)].map(date => nativeTimes(findPrayerDay(times, date)!, date, location));
    if (days.includes(null)) return 'tooFar';
    return days.some(day => parseInt(day!.times[YATSI], 10) >= 24) ? 'lateYatsi' : null;
};

export const canNotifyFor = async (location: PrayerLocation) => (await notifyProblem(location)) !== 'tooFar';

/**
 * The times part of the native config: what both the notifications and the widgets need.
 * In fasting mode every day is a fasting day, whose countdown to imsak and akşam reads sahur and iftar.
 */
const buildTimesData = (location: PrayerLocation, times: PrayerTime[], t: TFunction, fastingMode: boolean): PrayerWidgetData => {
    const yesterday = addDays(HAS_INSTANTS_NATIVE ? placeNow(location.zone) : new Date(), -1);
    const first = rowIndex(times, yesterday);
    const days = Array.from({ length: NATIVE_DAYS }, (_, i) => i).flatMap(i => {
        const day = times[first + i];
        const date = addDays(yesterday, i);
        const native = day && nativeTimes(day, date, location);
        return native ? [{
            date: isoDate(date),
            ...native,
            // Only the Hijri date: the phone already shows the Gregorian one
            info: day.hicri,
            ramadan: isRamadanDay(day.hicri),
            fasting: isFastingDay(day.hicri, fastingMode),
        }] : [];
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
const buildSpecialDayReminders = (days: PrayerWidgetData['days'], settings: PrayerNotificationSettings, t: TFunction, language: string) => {
    const maghrib = (date: Date) => {
        const day = days.find(d => d.date === isoDate(date));
        return day && (day.at ? new Date(day.at[AKSAM]) : withTime(date, day.times[AKSAM]));
    };
    return planSpecialDayReminders(new Date(), settings.specialDays, maghrib).map(reminder => ({
        at: reminder.at.getTime(),
        ...specialDayReminderTexts(reminder, t, language),
    }));
};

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
    await PrayerNotification.start(JSON.stringify(buildNotificationConfig(timesData, t, settings, buildSpecialDayReminders(timesData.days, settings, t, language))));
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
