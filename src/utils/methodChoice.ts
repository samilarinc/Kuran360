import { PRAYER_METHODS, PRAYER_METHOD_IDS, PrayerMethodId } from '@/data/prayerMethods';
import { placeNow } from '@/utils/placeTime';
import { AsrFactor, PrayerPlace } from '@/utils/prayerCalc';
import { Calculation, dayMinutes, recordDays } from '@/utils/prayerRows';

/** Which prayer time methods can be chosen at a place: those that give all six times on every day of its record */

/** Why not: only worked out for Türkiye, no ikindi and yatsı in the institution's tables, or days without night or sun */
export type MethodProblem = 'turkiyeOnly' | 'timesMissing' | 'noNight';

/** Used where the chosen method can't be, in this order: Diyanet's has no yatsı at midsummer south of 48°S */
export const FALLBACK_METHODS: PrayerMethodId[] = ['diyanet', 'mwl'];

/** Nearer to the equator a method that works on the longest and the shortest day works on all (checked with the city list) */
const EVERY_DAY_FROM = 45;

const worksAllYear = (calculation: Calculation, year: number) => {
    const solstices = [year, year + 1].flatMap(y => [new Date(y, 5, 21), new Date(y, 11, 21)]);
    if (!solstices.every(date => dayMinutes(calculation, date))) return false;
    if (Math.abs(calculation.place.lat) < EVERY_DAY_FROM) return true;
    const [date, last] = recordDays(year);
    for (; date <= last; date.setDate(date.getDate() + 1)) {
        if (!dayMinutes(calculation, date)) return false;
    }
    return true;
};

/** null: the method can be chosen at the place */
export const methodProblem = (
    place: PrayerPlace, method: PrayerMethodId, asrFactor: AsrFactor | null = null, year = placeNow(place.zone).getFullYear(),
): MethodProblem | null => {
    const { temkin, missing } = PRAYER_METHODS[method];
    if (temkin && temkin.country !== place.country) return 'turkiyeOnly';
    if (missing.length > 0) return 'timesMissing';
    return worksAllYear({ place, method, asrFactor }, year) ? null : 'noNight';
};

/** Every method with what keeps it from being chosen at the place; up to a tenth of a second of work far north, so not for the app's start */
export const methodsAt = (place: PrayerPlace, asrFactor: AsrFactor | null = null) =>
    PRAYER_METHOD_IDS.map(id => ({ id, problem: methodProblem(place, id, asrFactor) }));

/** The method used in the place's country, to be offered and never applied by itself; null when unknown or not possible there */
export const suggestedMethod = (place: PrayerPlace): PrayerMethodId | null => {
    const id = PRAYER_METHOD_IDS.find(method => PRAYER_METHODS[method].countries.includes(place.country));
    return id && !methodProblem(place, id) ? id : null;
};
