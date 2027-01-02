/**
 * The floating prayer reminder: the prayer whose time is about to run out, until it is marked as prayed on this
 * device, here or on its notification. Nothing is counted as missed here; that is only ever the user's own answer on a notification.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { answerPrayed, getPrayerStatus, isoDate, PRAYER_KEYS } from '@/services/prayerTimes';
import { PrayerTime } from '@/types';
import { shownTime } from '@/utils/placeTime';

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
    /** Whole minutes left, as on the countdown; 0 in the last one */
    minutes: number;
    /** "19:42" on the place's clock */
    startsAt: string;
    endsAt: string;
    /** How much of its time is over, 0 to 1 */
    passed: number;
}

/** The prayer whose time ends within REMIND_BEFORE_MS; its day is the one its time began on (Isha after midnight) */
export const endingPrayer = (times: PrayerTime[], now: Date, zone: string): EndingPrayer | null => {
    const status = getPrayerStatus(times, now, zone);
    if (!status || status.currentIndex === SUNRISE) return null;
    const left = status.nextAt.getTime() - now.getTime();
    if (left > REMIND_BEFORE_MS) return null;
    const { currentAt, currentIndex, currentDate, nextAt } = status;
    return {
        id: `${isoDate(currentDate)}:${currentIndex}`,
        key: PRAYER_KEYS[currentIndex],
        minutes: Math.floor(left / 60_000),
        startsAt: shownTime(status.currentTime),
        endsAt: shownTime(status.nextTime),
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
    answerPrayed(id);
    const marks = (await loadPrayed()).filter(mark => mark !== id);
    await AsyncStorage.setItem(PRAYED_KEY, JSON.stringify([...marks, id].slice(-KEPT_MARKS)));
};
