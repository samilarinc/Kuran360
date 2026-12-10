/**
 * Fasting days and how the prayer countdown names them. Pure logic, shared by the prayer times screen and the
 * notification / widget data (the native side gets the result per day, see buildTimesData).
 */

/** PRAYER_KEYS indexes of imsak (the end of sahur) and akşam (iftar) */
const IMSAK = 0;
const AKSAM = 4;

/** Whether a day of the prayer times data is in Ramadan; the data's Hijri text is always Turkish ("12 Ramazan 1448") */
export const isRamadanDay = (hicri: string | undefined) => !!hicri && hicri.includes('Ramazan');

/** A fasting day: every day of Ramadan, and every day while fasting mode is on */
export const isFastingDay = (hicri: string | undefined, fastingMode: boolean) => fastingMode || isRamadanDay(hicri);

/**
 * On a fasting day the countdown to imsak is the time left for sahur and the one to akşam the time to iftar;
 * null for the other prayers and on other days. `fastingDay` is about the day the countdown runs to.
 */
export const fastingCountdownKind = (nextIndex: number, fastingDay: boolean): 'sahur' | 'iftar' | null => {
    if (!fastingDay) return null;
    if (nextIndex === IMSAK) return 'sahur';
    if (nextIndex === AKSAM) return 'iftar';
    return null;
};
