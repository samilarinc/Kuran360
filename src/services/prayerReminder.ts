/**
 * The floating prayer reminder: the prayer whose time is about to run out, until it is marked as prayed on this
 * device. Nothing is counted as missed here; that is only ever the user's own answer on a notification.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMissedPrayers, getPrayerStatus, PRAYER_KEYS } from '@/services/prayerTimes';
import { PrayerTime } from '@/types';

const PRAYED_KEY = 'prayerReminder.prayed.v1';
export const REMIND_BEFORE_MS = 30 * 60_000;
/** Marks kept: only the current prayer's matters */
const KEPT_MARKS = 5;
/** Not a prayer: the time after sunrise */
const SUNRISE = PRAYER_KEYS.indexOf('gunes');

export interface EndingPrayer {
    /** "yyyy-MM-dd:index", the notifications' own key for a prayer */
    id: string;
    key: (typeof PRAYER_KEYS)[number];
    minutes: number;
    startsAt: Date;
    endsAt: Date;
    /** How much of its time is over, 0 to 1 */
    passed: number;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** The prayer whose time ends within REMIND_BEFORE_MS; its day is the one its time began on (Isha after midnight) */
export const endingPrayer = (times: PrayerTime[], now = new Date()): EndingPrayer | null => {
    const status = getPrayerStatus(times, now);
    if (!status || status.currentIndex === SUNRISE) return null;
    const left = status.nextAt.getTime() - now.getTime();
    if (left > REMIND_BEFORE_MS) return null;
    const { currentAt, currentIndex, nextAt } = status;
    return {
        id: `${currentAt.getFullYear()}-${pad(currentAt.getMonth() + 1)}-${pad(currentAt.getDate())}:${currentIndex}`,
        key: PRAYER_KEYS[currentIndex],
        minutes: Math.max(1, Math.ceil(left / 60_000)),
        startsAt: currentAt,
        endsAt: nextAt,
        passed: 1 - left / (nextAt.getTime() - currentAt.getTime()),
    };
};

export const loadPrayed = async (): Promise<string[]> => {
    try {
        const stored = JSON.parse((await AsyncStorage.getItem(PRAYED_KEY)) ?? '[]');
        return Array.isArray(stored) ? stored : [];
    } catch {
        return [];
    }
};

export const markPrayed = async (id: string) => {
    const marks = (await loadPrayed()).filter(mark => mark !== id);
    await AsyncStorage.setItem(PRAYED_KEY, JSON.stringify([...marks, id].slice(-KEPT_MARKS)));
};

/** Already answered "Kılmadım" on its notification */
export const isMarkedMissed = (id: string) => getMissedPrayers().some(entry => `${entry.date}:${entry.index}` === id);
