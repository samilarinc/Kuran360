import { PRAYER_METHODS, PrayerMethod, PrayerMethodId, PrayerName, Rounding } from '@/data/prayerMethods';
import { DiyanetPlace, countryCode, diyanetDay } from '@/utils/diyanetCalc';
import { CalendarDay, HORIZON, RAD, SolarDay, asrAltitude, dayStart, daysAhead, hourAngleMinutes, solarDay, sunAt } from '@/utils/solar';
import { zoneDay, zoneOffset } from '@/utils/timeZones';
import { isUmmAlQuraRamadan } from '@/utils/ummAlQura';

/** Prayer times worked out on the device from a place's coordinates. The methods are data: src/data/prayerMethods.ts */

export interface PrayerPlace extends DiyanetPlace {
    /** IANA name, e.g. "Europe/Istanbul" */
    zone: string;
    /** Metres above the sea; null gives sea level times, up to five minutes early at sunset where a method looks at heights */
    height: number | null;
    /** Where the place is, when Diyanet's own tables are for a point far from it: what every other method takes */
    town?: { lat: number; lng: number };
}

export type AsrFactor = 1 | 2;

/** Epoch milliseconds on a whole minute; null for what the method doesn't define or the sun doesn't bring */
export type PrayerInstants = Record<PrayerName, number | null>;

/** Minutes from the calendar day's 00:00 UTC */
type DayMinutes = Record<PrayerName, number | null>;

const MINUTES_PER_DAY = 1440;
/** Our sun is right to a second or so: a time that only just passes a minute is not pushed a whole minute on */
const ROUNDING_SLACK = 0.05;

const ROUND: Record<Rounding, (minutes: number) => number> = {
    nearest: minutes => Math.floor(minutes + 0.5),
    up: minutes => Math.ceil(minutes - ROUNDING_SLACK),
    down: minutes => Math.floor(minutes + ROUNDING_SLACK),
};

/** The calendar day `days` after another one */
export const shiftDay = ({ year, month, day }: CalendarDay, days: number): CalendarDay => {
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

/** Minutes the sun needs to sink from the horizon to `depth` degrees below it on the shortest day */
const winterDescent = (latitude: number, depth: number) => {
    const solstice = -23.44 * RAD;
    const until = (altitude: number) => hourAngleMinutes(altitude * RAD, latitude * RAD, solstice);
    const end = until(-depth);
    const start = until(0);
    return end === null || start === null ? null : end - start;
};

/** Minutes the method adds to its rules at the place, before rounding; null where it gives no times */
export const marginsAt = (method: PrayerMethod, place: PrayerPlace): PrayerMethod['margins'] | null => {
    if (!method.temkin) return method.margins;
    if (countryCode(place.country) !== method.temkin.country) return null;
    const temkin = winterDescent(place.lat, method.temkin.depth);
    if (temkin === null) return null;
    const { imsak, gunes, ogle, ikindi, aksam, yatsi } = method.margins;
    const add = (margin: number | null, sign: number) => (margin === null ? null : margin + sign * temkin);
    return {
        imsak: add(imsak, -1), gunes: add(gunes, -1), ogle: add(ogle, 1), ikindi: add(ikindi, 1), aksam: add(aksam, 1), yatsi: add(yatsi, 1),
    };
};

/** Altitude of the sun at sunrise and sunset as the method sees them from this height */
export const horizonOf = ({ horizon = HORIZON, height }: PrayerMethod, metres: number) => {
    if (height?.rule === 'dip') return horizon - height.degreesPerRootMetre * Math.sqrt(Math.max(0, metres));
    if (height?.rule === 'highland' && metres >= height.from) return height.horizon;
    return horizon;
};

/** A day by angles as the method states it; far north and south the times can run into each other, see `inOrder` */
const statedMinutes = (method: PrayerMethod, place: PrayerPlace, day: CalendarDay, asrFactor: AsrFactor | null, offset: number): DayMinutes | null => {
    const margins = marginsAt(method, place);
    if (!margins) return null;
    const at = (date: CalendarDay, latitude = place.lat) => solarDay(latitude, place.lng, date, offset);
    const today = at(day);
    const horizon = horizonOf(method, place.height ?? 0);
    const sunrise = today.at(HORIZON, -1);
    const sunset = today.at(HORIZON, 1);
    const fajr = (sky: SolarDay) => sky.at(-method.fajrAngle, -1);
    const fajrByDayEnd = () => {
        const { declination } = sunAt((dayStart(day) + MINUTES_PER_DAY) * 60000);
        const angle = hourAngleMinutes(-method.fajrAngle * RAD, place.lat * RAD, declination);
        return angle === null ? null : today.noon - angle;
    };
    const isha = (sky: SolarDay) => (method.ishaAngle === null ? null : sky.at(-method.ishaAngle, 1));

    const exact: DayMinutes = {
        imsak: method.fajrSunAtDayEnd ? fajrByDayEnd() : fajr(today),
        gunes: today.at(horizon, -1),
        ogle: today.noon,
        ikindi: asrFactor && sunset !== null ? today.at(declination => asrAltitude(asrFactor, place.lat * RAD, declination), 1) : null,
        aksam: today.at(method.maghribAngle === null ? horizon : -method.maghribAngle, 1),
        yatsi: isha(today),
    };

    const rule = method.highLatitude;
    if (rule?.rule === 'fajrNightShare') {
        const tooEarly = exact.imsak === null || exact.imsak < today.noon - MINUTES_PER_DAY / 2 + rule.from;
        if (tooEarly) exact.imsak = sunrise === null || sunset === null ? null : sunrise - rule.share * (MINUTES_PER_DAY - (sunset - sunrise));
    } else if (rule && sunrise !== null && sunset !== null) {
        const nightBefore = (sky: (date: CalendarDay) => SolarDay, from: number | null) => {
            const evening = sky(shiftDay(day, -1)).at(HORIZON, 1);
            return from === null || evening === null ? null : from - evening + MINUTES_PER_DAY;
        };
        if (Math.abs(place.lat) >= rule.from && Math.abs(place.lat) <= rule.to) {
            const model = (date: CalendarDay) => at(date, Math.sign(place.lat) * rule.latitude);
            if (exact.imsak === null) {
                const night = nightBefore(at, sunrise);
                const modelSunrise = model(day).at(HORIZON, -1)!;
                const share = (modelSunrise - fajr(model(day))!) / nightBefore(model, modelSunrise)!;
                exact.imsak = night === null ? null : sunrise - share * night;
            }
            const nextSunrise = at(shiftDay(day, 1)).at(HORIZON, -1);
            if (exact.yatsi === null && nextSunrise !== null) {
                const modelSunset = model(day).at(HORIZON, 1)!;
                const share = (isha(model(day))! - modelSunset) / (model(shiftDay(day, 1)).at(HORIZON, -1)! + MINUTES_PER_DAY - modelSunset);
                exact.yatsi = sunset + share * (nextSunrise + MINUTES_PER_DAY - sunset);
            }
        }
    }

    const rounded = (name: PrayerName) => {
        const time = exact[name];
        const margin = margins[name];
        const rounding = method.rounding[name];
        return time === null || margin === null || rounding === null ? null : ROUND[rounding](time + margin);
    };
    const times: DayMinutes = {
        imsak: rounded('imsak'), gunes: rounded('gunes'), ogle: rounded('ogle'),
        ikindi: rounded('ikindi'), aksam: rounded('aksam'), yatsi: rounded('yatsi'),
    };
    if (method.ishaMinutes && times.aksam !== null) {
        times.yatsi = times.aksam + (isUmmAlQuraRamadan(day) ? method.ishaMinutes.ramadan : method.ishaMinutes.usual);
    }
    return times;
};

/** Without the times that come too late or too early to have a prayer between them, where the sun hardly rises or sets */
const inOrder = (times: DayMinutes, nextImsak: () => number | null): DayMinutes => {
    const { imsak, gunes, ogle, ikindi, aksam, yatsi } = times;
    const before = (a: number | null, b: number | null) => a === null || b === null || a < b;
    // Before midnight no yatsı can meet the next imsak
    const late = yatsi !== null && ogle !== null && yatsi >= ogle + MINUTES_PER_DAY / 2 - 10;
    return {
        imsak: before(imsak, gunes) ? imsak : null,
        gunes: before(gunes, ogle) ? gunes : null,
        ogle,
        ikindi: before(ogle, ikindi) && before(ikindi, aksam) ? ikindi : null,
        aksam: before(ogle, aksam) ? aksam : null,
        yatsi: before(aksam, yatsi) && (!late || before(yatsi, nextImsak())) ? yatsi : null,
    };
};

const solarMinutes = (method: PrayerMethod, place: PrayerPlace, day: CalendarDay, asrFactor: AsrFactor | null, offset: number) => {
    const times = statedMinutes(method, place, day, asrFactor, offset);
    return times && inOrder(times, () => {
        const imsak = statedMinutes(method, place, shiftDay(day, 1), asrFactor, offset)!.imsak;
        return imsak === null ? null : imsak + MINUTES_PER_DAY;
    });
};

const diyanetMinutes = (place: PrayerPlace, day: CalendarDay, asrFactor: AsrFactor, offset: number): DayMinutes => {
    const times = diyanetDay(place, day, asrFactor);
    const shift = MINUTES_PER_DAY * daysAhead(times.ogle!, offset);
    const rounded = (time: number | null) => (time === null ? null : ROUND.nearest(time) - shift);
    return {
        imsak: rounded(times.imsak), gunes: rounded(times.gunes), ogle: rounded(times.ogle),
        ikindi: rounded(times.ikindi), aksam: rounded(times.aksam), yatsi: rounded(times.yatsi),
    };
};

const NO_TIMES: PrayerInstants = { imsak: null, gunes: null, ogle: null, ikindi: null, aksam: null, yatsi: null };

/**
 * The six times of a calendar day at a place, as instants: yatsı can fall after midnight, and the clock can change
 * during the day. `asrFactor` is the user's choice; without it the method's own is used.
 */
export const calcPrayerTimes = (place: PrayerPlace, day: CalendarDay, methodId: PrayerMethodId, asrFactor?: AsrFactor): PrayerInstants => {
    const method = PRAYER_METHODS[methodId];
    const factor = asrFactor ?? method.asrFactor;
    const start = dayStart(day);
    // The clock at the place's solar noon tells which of the two days next to the date line is meant
    const offset = zoneOffset(place.zone, (start + 720 - 4 * place.lng) * 60000);
    const minutes = method.calculation === 'diyanet'
        ? diyanetMinutes(place, day, factor ?? 1, offset)
        : solarMinutes(method, { ...place, ...place.town }, day, factor, offset);
    if (!minutes) return { ...NO_TIMES };
    const instant = (time: number | null) => (time === null ? null : (start + time) * 60000);
    return {
        imsak: instant(minutes.imsak), gunes: instant(minutes.gunes), ogle: instant(minutes.ogle),
        ikindi: instant(minutes.ikindi), aksam: instant(minutes.aksam), yatsi: instant(minutes.yatsi),
    };
};

/** The times of today's date at the place, whatever the phone's own clock is set to */
export const calcPrayerTimesNow = (place: PrayerPlace, now: number, methodId: PrayerMethodId, asrFactor?: AsrFactor) =>
    calcPrayerTimes(place, zoneDay(place.zone, now), methodId, asrFactor);
