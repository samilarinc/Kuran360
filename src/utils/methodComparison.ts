import { PRAYER_METHODS, PRAYER_METHOD_IDS, TWO_SEVENTHS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { yatsiAngle } from '@/utils/diyanetCalc';
import { MethodProblem, methodProblem } from '@/utils/methodChoice';
import { AsrFactor, PrayerInstants, PrayerPlace, calcPrayerTimes } from '@/utils/prayerCalc';
import { skyColor, sunAltitude } from '@/utils/sky';
import { CalendarDay, HORIZON } from '@/utils/solar';
import { zoneOffset } from '@/utils/timeZones';

/** What the calculation method screen shows: the methods in order, and one day's times by each of them */

export interface MethodOption {
    id: PrayerMethodId;
    problem: MethodProblem | null;
}

const SLICE_MS = 12;
const pause = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });

/** methodsAt in slices with room for frames and taps between them; null when `isCancelled` */
export const loadMethodOptions = async (place: PrayerPlace, asrFactor: AsrFactor | null, isCancelled: () => boolean): Promise<MethodOption[] | null> => {
    const options: MethodOption[] = [];
    let sliceEnd = 0;
    for (const id of PRAYER_METHOD_IDS) {
        if (Date.now() >= sliceEnd) {
            await pause();
            if (isCancelled()) return null;
            sliceEnd = Date.now() + SLICE_MS;
        }
        options.push({ id, problem: methodProblem(place, id, asrFactor) });
    }
    return options;
};

/** The method of the place's country first, those that can't be chosen last */
export const orderMethods = (options: MethodOption[], country: string) => {
    const usable = options.filter(({ problem }) => !problem);
    const local = usable.find(({ id }) => PRAYER_METHODS[id].countries.includes(country))?.id ?? null;
    return {
        local,
        ordered: [...usable.filter(({ id }) => id === local), ...usable.filter(({ id }) => id !== local), ...options.filter(({ problem }) => problem)],
    };
};

export interface ComparedMethod {
    id: PrayerMethodId;
    times: PrayerInstants;
}

/** Every method's times of a day, with the user's ikindi as they would have after choosing it. Without those that have no time at the place. */
export const compareMethods = (place: PrayerPlace, day: CalendarDay, asrFactor: AsrFactor | null): ComparedMethod[] =>
    PRAYER_METHOD_IDS
        .map(id => ({ id, times: calcPrayerTimes(place, day, id, asrFactor ?? undefined) }))
        .filter(({ times }) => Object.values(times).some(time => time !== null));

/** Earliest first, the one in use before others at the same minute, those without the prayer last */
export const sortByTime = (methods: ComparedMethod[], prayer: PrayerName, used: PrayerMethodId) =>
    [...methods].sort((a, b) =>
        (a.times[prayer] ?? Infinity) === (b.times[prayer] ?? Infinity)
            ? Number(b.id === used) - Number(a.id === used)
            : (a.times[prayer] ?? Infinity) - (b.times[prayer] ?? Infinity));

const MINUTE = 60000;
/** Nearly equal times keep their distance in scale instead of filling the line */
const LEAST_HALF_SPAN = 14;
const SKY_STEPS = 12;
const TICK_STEPS = [5, 10, 15, 20, 30, 60, 120, 180];

export interface TimeLine {
    /** Instants at the line's two ends */
    from: number;
    to: number;
    /** The sky's colours from one end to the other, evenly apart */
    sky: string[];
    /** Round times on the place's clock */
    ticks: number[];
}

/** The line that has every method's time of a prayer on it; null when none has one */
export const timeLine = (place: PrayerPlace, times: (number | null)[], maxTicks: number): TimeLine | null => {
    const known = times.filter(time => time !== null);
    if (known.length === 0) return null;
    const [first, last] = [Math.min(...known) / MINUTE, Math.max(...known) / MINUTE];
    const half = Math.max(LEAST_HALF_SPAN, ((last - first) / 2) * 1.2 + 4);
    const from = (first + last) / 2 - half;
    const step = TICK_STEPS.find(minutes => (2 * half) / minutes <= maxTicks) ?? TICK_STEPS[TICK_STEPS.length - 1];
    const offset = zoneOffset(place.zone, from * MINUTE);
    const ticks: number[] = [];
    for (let tick = Math.ceil((from + offset) / step) * step - offset; tick < from + 2 * half; tick += step) ticks.push(tick * MINUTE);
    return {
        from: from * MINUTE,
        to: (from + 2 * half) * MINUTE,
        sky: Array.from({ length: SKY_STEPS + 1 }, (_, i) => skyColor(sunAltitude(place.lat, place.lng, (from + (2 * half * i) / SKY_STEPS) * MINUTE))),
        ticks,
    };
};

/** What brings a prayer's time in a method on a day */
export type PrayerRule =
    | { kind: 'sunBelow'; angle: number }
    | { kind: 'sunrise' | 'noon' | 'shadowTwoSevenths' | 'shadowOnce' | 'shadowTwice' | 'sunset' }
    | { kind: 'afterMaghrib'; usual: number; ramadan: number }
    /** The night doesn't get dark enough, or hardly, and the method takes a share of it */
    | { kind: 'nightShare' }
    /** Diyanet's far north, where day and night count as at least five hours */
    | { kind: 'shortestDay' }
    /** Diyanet's ikindi at öğle on days the sun stays down */
    | { kind: 'noShadow' }
    /** Not in the institution's tables */
    | { kind: 'notPrinted' }
    | { kind: 'notToday' };

/** More than the minutes' rounding and the methods' slightly different suns make */
const ANGLE_SLACK = 0.7;

export const prayerRule = (place: PrayerPlace, { id, times }: ComparedMethod, prayer: PrayerName, asrFactor: AsrFactor | null): PrayerRule => {
    const method = PRAYER_METHODS[id];
    const time = times[prayer];
    if (method.missing.includes(prayer)) return { kind: 'notPrinted' };
    if (time === null) return { kind: 'notToday' };
    const { lat, lng } = method.calculation === 'diyanet' ? place : { ...place, ...place.town };
    const sunIsAt = (altitude: number) =>
        Math.abs(sunAltitude(lat, lng, time - (method.margins[prayer] ?? 0) * MINUTE) - altitude) < ANGLE_SLACK;
    const below = (angle: number): PrayerRule => (method.temkin || sunIsAt(-angle) ? { kind: 'sunBelow', angle } : { kind: 'nightShare' });
    const atHorizon = (kind: 'sunrise' | 'sunset'): PrayerRule =>
        (method.calculation === 'diyanet' && !sunIsAt(HORIZON) ? { kind: 'shortestDay' } : { kind });
    switch (prayer) {
        case 'imsak': return below(method.fajrAngle);
        case 'gunes': return atHorizon('sunrise');
        case 'ogle': return { kind: 'noon' };
        case 'ikindi':
            if (method.calculation === 'diyanet' && time === times.ogle) return { kind: 'noShadow' };
            if ((asrFactor ?? method.asrFactor) === TWO_SEVENTHS) return { kind: 'shadowTwoSevenths' };
            return { kind: (asrFactor ?? method.asrFactor) === 2 ? 'shadowTwice' : 'shadowOnce' };
        case 'aksam': return method.maghribAngle === null ? atHorizon('sunset') : below(method.maghribAngle);
        case 'yatsi':
            if (method.ishaMinutes) return { kind: 'afterMaghrib', ...method.ishaMinutes };
            return below(method.calculation === 'diyanet' ? yatsiAngle(place) : method.ishaAngle!);
    }
};

/** Minutes of caution between the rule and the printed time; 'temkin': those of Türkiye Takvimi, which change with the place */
export const prayerMargin = (id: PrayerMethodId, prayer: PrayerName): number | 'temkin' =>
    (PRAYER_METHODS[id].temkin ? 'temkin' : Math.round(Math.abs(PRAYER_METHODS[id].margins[prayer] ?? 0)));
