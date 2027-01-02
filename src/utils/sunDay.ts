import { PRAYER_METHODS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { PrayerRule, prayerRule } from '@/utils/methodComparison';
import { placeOffset } from '@/utils/placeTime';
import { AsrFactor, PrayerPlace, calcPrayerTimes, horizonOf, marginsAt, shiftDay } from '@/utils/prayerCalc';
import { sunPosition } from '@/utils/sky';
import { CalendarDay, RAD, dayStart, solarDay } from '@/utils/solar';
import { zoneDay, zoneOffset } from '@/utils/timeZones';

/** One day of the sun at a place, with the six times a method takes from it: what the sun scene shows */

const MINUTE = 60000;
const HALF_DAY = 720;
const NAMES: PrayerName[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
/** Rules that are about a place of the sun; the others have no moment of their own before the margin */
const SUN_RULES: PrayerRule['kind'][] = ['sunBelow', 'sunrise', 'noon', 'shadowTwoSevenths', 'shadowOnce', 'shadowTwice', 'sunset'];

export interface SunMoment {
    name: PrayerName;
    /** The time in the timetable (epoch milliseconds, as all instants here) */
    at: number;
    /** When the sun is where the rule wants it; `at` itself for rules that don't ask the sun */
    sunAt: number;
    /** Whole minutes from the sun's moment to the timetable's, negative when the timetable is earlier; 0 without a margin */
    margin: number;
    rule: PrayerRule;
}

export interface SunDay {
    date: CalendarDay;
    /** From one solar midnight to the next, longer when a prayer time falls outside */
    start: number;
    end: number;
    noon: number;
    /** In the day's order, without those the method doesn't have or the sun doesn't bring */
    moments: SunMoment[];
    /** Those others, with the rule that says why */
    absent: { name: PrayerName; rule: PrayerRule }[];
    /** Every time from yesterday's to tomorrow's */
    around: { name: PrayerName; at: number }[];
    /** The coordinates the method takes */
    lat: number;
    lng: number;
    zone: string;
    /** Altitude of the sun's centre at which it goes down by the method */
    horizon: number;
    /** Which way one looks to have the sun's arc in front: it runs to the right facing south, to the left facing north */
    facesSouth: boolean;
    /** The shadow at noon and how much longer it has grown at ikindi, in lengths of the stick; null while noon is dark */
    shadow: { noon: number; growth: number } | null;
}

const sunPlace = (place: PrayerPlace, method: PrayerMethodId) =>
    (PRAYER_METHODS[method].calculation === 'diyanet' ? place : { ...place, ...place.town });

/** Solar noon of a calendar day: the same one calcPrayerTimes takes */
const noonOf = (place: PrayerPlace, method: PrayerMethodId, date: CalendarDay) => {
    const { lat, lng } = sunPlace(place, method);
    const start = dayStart(date);
    const offset = zoneOffset(place.zone, (start + HALF_DAY - 4 * lng) * MINUTE);
    return (start + solarDay(lat, lng, date, offset).noon) * MINUTE;
};

/** The instant near `guess` at which a rising or falling value passes zero; the guess when it doesn't within three minutes */
const crossing = (value: (ms: number) => number, guess: number) => {
    let [from, to] = [guess - 3 * MINUTE, guess + 3 * MINUTE];
    const before = value(from);
    if (before * value(to) > 0) return guess;
    while (to - from > 500) {
        const middle = (from + to) / 2;
        if (value(middle) * before > 0) from = middle;
        else to = middle;
    }
    return (from + to) / 2;
};

export const makeSunDay = (place: PrayerPlace, method: PrayerMethodId, asrFactor: AsrFactor | null, date: CalendarDay): SunDay => {
    const rules = PRAYER_METHODS[method];
    const { lat, lng, height } = sunPlace(place, method);
    const noon = noonOf(place, method, date);
    const horizon = horizonOf(rules, height ?? 0);
    const altitude = (ms: number) => sunPosition(lat, lng, ms).altitude;
    const highest = altitude(noon);
    const growth = asrFactor ?? rules.asrFactor ?? 1;
    const shadow = highest > 0 ? { noon: 1 / Math.tan(highest * RAD), growth } : null;

    const [yesterday, times, tomorrow] = [-1, 0, 1].map(days => calcPrayerTimes(place, shiftDay(date, days), method, asrFactor ?? undefined));
    const margins = marginsAt(rules, sunPlace(place, method));

    const moments = NAMES.flatMap((name): SunMoment[] => {
        const at = times[name];
        if (at === null) return [];
        const rule = prayerRule(place, { id: method, times }, name, asrFactor);
        const exact = SUN_RULES.includes(rule.kind) ? margins?.[name] ?? 0 : 0;
        const margin = Math.round(exact);
        const about = at - exact * MINUTE;
        const sunAt = () => {
            switch (rule.kind) {
                case 'sunrise':
                case 'sunset': return crossing(ms => altitude(ms) - horizon, about);
                case 'sunBelow': return crossing(ms => altitude(ms) + rule.angle, about);
                case 'noon': return noon;
                case 'shadowTwoSevenths':
                case 'shadowOnce':
                case 'shadowTwice': return crossing(ms => altitude(ms) - Math.atan(1 / (growth + shadow!.noon)) / RAD, about);
                default: return at;
            }
        };
        // Without a margin the two are the same but for the rounding to a minute, which is no distance to show
        return [{ name, at, sunAt: margin === 0 ? at : sunAt(), margin, rule }];
    });

    return {
        date,
        absent: NAMES.filter(name => times[name] === null).map(name => ({ name, rule: prayerRule(place, { id: method, times }, name, asrFactor) })),
        start: Math.min(noon - HALF_DAY * MINUTE, ...moments.map(({ at }) => at - 20 * MINUTE)),
        end: Math.max(noon + HALF_DAY * MINUTE, ...moments.map(({ at }) => at + 20 * MINUTE)),
        noon,
        moments,
        around: [yesterday, times, tomorrow].flatMap(day => NAMES.flatMap(name => (day[name] === null ? [] : [{ name, at: day[name] }]))),
        lat, lng, zone: place.zone, horizon,
        // Between the tropics the sun changes sides over the year; the view keeps the one it has on most days
        facesSouth: lat >= 0,
        shadow,
    };
};

/** The day, from solar midnight to solar midnight, that an instant belongs to: just after midnight it is still the last one */
export const sunDate = (place: PrayerPlace, method: PrayerMethodId, ms: number): CalendarDay => {
    const date = zoneDay(place.zone, ms);
    const fromNoon = (ms - noonOf(place, method, date)) / MINUTE;
    return shiftDay(date, fromNoon < -HALF_DAY ? -1 : fromNoon >= HALF_DAY ? 1 : 0);
};

/** Now, as the prayer times screen has it: in Türkiye by the phone's clock even when that is set an hour ahead by hand */
export const sunNow = (zone: string, ms = Date.now()) => ms + (placeOffset(zone, ms) - zoneOffset(zone, ms)) * MINUTE;

/** The prayer time that is running */
export const runningAt = ({ around }: SunDay, ms: number): PrayerName | null => {
    let running: PrayerName | null = null;
    for (const { name, at } of around) {
        if (at > ms) break;
        running = name;
    }
    return running;
};

/**
 * The moment whose margin is passing: 'after' the sun has come to its place and the timetable's time hasn't, 'before'
 * when the timetable is ahead of the sun.
 */
export const marginAt = ({ moments }: SunDay, ms: number): { moment: SunMoment; side: 'after' | 'before'; minutes: number } | null => {
    for (const moment of moments) {
        const { at, sunAt, margin } = moment;
        if (margin > 0 && ms >= sunAt && ms < at) return { moment, side: 'after', minutes: Math.min(margin, Math.ceil((at - ms) / MINUTE)) };
        if (margin < 0 && ms >= at && ms < sunAt) return { moment, side: 'before', minutes: Math.min(-margin, Math.ceil((sunAt - ms) / MINUTE)) };
    }
    return null;
};
