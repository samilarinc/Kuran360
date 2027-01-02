import { CalendarDay, HORIZON, RAD, asrAltitude, dayStart, hourAngleMinutes, wrapDegrees } from '@/utils/solar';

/**
 * Diyanet's own calculation, found again from its 2025-2027 tables. What looks odd here is what the tables do: an
 * old sun, its place taken once a day at 00:00 UTC for all six times, and the estimates of northern summers. "Fixing"
 * any of it moves times by a minute or more. Times are minutes from the calendar day's 00:00 UTC, not rounded.
 */

export interface DiyanetPlace {
    lat: number;
    lng: number;
    /** ISO 3166 code of two letters: it decides yatsı's angle */
    country: string;
}

interface DayTimes {
    imsak: number | null;
    gunes: number;
    ogle: number;
    ikindi: number;
    aksam: number;
    yatsi: number | null;
}

/** North of this latitude imsak and yatsı are estimated in summer */
const ESTIMATED_FROM = 44.385;
/** Here the limits of the shortest day and night no longer move back from day to day */
const FAR_NORTH = 60;
const FULL_DAY = 1440;
/** Day and night last at least five hours: 2.5 on each side of öğle, 9.5 at most */
const SHORTEST_HALF_DAY = 150;
const LONGEST_HALF_DAY = 570;
const PASSAGE_MINUTES = 20;

/** Countries with yatsı at 16° everywhere; measured in the tables, no reason for the list is known */
const YATSI_16_COUNTRIES = new Set(['US', 'CA', 'CN', 'FR', 'HR', 'IT', 'KZ', 'MN', 'RO', 'RS', 'RU', 'BA']);
export const yatsiAngle = ({ lat, country }: DiyanetPlace) => (lat > ESTIMATED_FROM || YATSI_16_COUNTRIES.has(country) ? 16 : 17);

/** In capitals; without a country yatsı would be ten minutes off in Rome and look right, so that is an error */
export const countryCode = (country: string | null | undefined) => {
    const code = country?.toUpperCase();
    if (!code || !/^[A-Z]{2}$/.test(code)) throw new Error(`Not a country code: ${country}`);
    return code;
};

/** Newcomb's sun of 1900 without aberration and with nutation in the obliquity only; declination and equation of time (min) */
const newcombSun = (day: CalendarDay) => {
    const u = (dayStart(day) / FULL_DAY + 2440587.5 - 2415020) / 36525;
    const longitude = 279.69668130500446 + 36000.76892 * u + 0.0003025 * u * u;
    const anomaly = (358.47583568005524 + 35999.04975 * u - 0.00015 * u * u - 0.0000033 * u ** 3) * RAD;
    const centre = (1.9194589828883957 - 0.004789 * u - 0.000014 * u * u) * Math.sin(anomaly)
        + (0.02008973590457621 - 0.0001 * u) * Math.sin(2 * anomaly) + 0.00042891574291958174 * Math.sin(3 * anomaly);
    const obliquity = (23.45233201701055 - 0.0130125 * u - 0.00000164 * u * u + 0.000000503 * u ** 3
        + 0.002490594291203637 * Math.cos((259.18 - 1934.142 * u) * RAD)
        + 0.00016939878094850302 * Math.cos(2 * longitude * RAD)) * RAD;
    const lambda = (longitude + centre) * RAD;
    const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(lambda), Math.cos(lambda)) / RAD;
    return {
        declination: Math.asin(Math.sin(obliquity) * Math.sin(lambda)),
        equationOfTime: 4 * wrapDegrees(longitude - rightAscension),
    };
};

const dayTimes = (place: DiyanetPlace, day: CalendarDay, asrFactor: number): DayTimes => {
    const { declination, equationOfTime } = newcombSun(day);
    const latitude = place.lat * RAD;
    const noon = 720 - equationOfTime - 4 * place.lng;
    const reach = (degrees: number) => hourAngleMinutes(degrees * RAD, latitude, declination);
    const dawn = reach(-18);
    const dusk = reach(-yatsiAngle(place));
    const halfDay = reach(HORIZON) ?? (declination * place.lat > 0 ? 720 : 0);
    const shadow = asrAltitude(asrFactor, latitude, declination);
    const asr = shadow === null ? null : hourAngleMinutes(shadow, latitude, declination);
    // Until 2026 Türkiye's tables rounded these two margins to .083 and .067 hours
    const rounded = place.country === 'TR' && day.year < 2027;
    const ogle = noon + (rounded ? 4.98 : 5);
    return {
        imsak: dawn === null ? null : noon - dawn,
        gunes: Math.min(noon - halfDay - 7, ogle - SHORTEST_HALF_DAY),
        ogle,
        ikindi: asr === null ? ogle : Math.max(ogle, noon + asr + (rounded ? 4.02 : 4)),
        aksam: Math.max(noon + halfDay + 7, ogle + SHORTEST_HALF_DAY),
        yatsi: dusk === null ? null : noon + dusk,
    };
};

/** A whole year north of ESTIMATED_FROM: the estimates depend on the days before and after */
const northernYear = (place: DiyanetPlace, year: number, asrFactor: number): DayTimes[] => {
    const first = Date.UTC(year, 0, 1);
    const indexOf = (month: number, day: number) => (Date.UTC(year, month - 1, day) - first) / 86400000;
    const days = Array.from({ length: indexOf(13, 1) }, (_, i) => {
        const date = new Date(first + i * 86400000);
        return dayTimes(place, { year, month: date.getUTCMonth() + 1, day: date.getUTCDate() }, asrFactor);
    });
    const middle = indexOf(6, 21);
    // The seasonal rules stop on 29 October
    const end = indexOf(10, 29);
    const farNorth = place.lat > FAR_NORTH;

    const earliest = days.map(d => d.ogle - LONGEST_HALF_DAY);
    const latest = days.map(d => d.ogle + LONGEST_HALF_DAY);
    const sunrise = days.map((d, i) => Math.max(d.gunes, earliest[i]));
    if (farNorth) {
        for (let i = middle - 1; i >= 0; i--) earliest[i] = Math.max(earliest[i], earliest[i + 1]);
        for (let i = middle + 1; i <= end; i++) earliest[i] = Math.max(earliest[i], earliest[i - 1]);
        for (let i = 1; i <= middle; i++) {
            if (days[i - 1].aksam > latest[i - 1]) latest[i] = Math.max(latest[i], latest[i - 1]);
        }
        for (let i = middle + 1; i <= end; i++) latest[i] = Math.min(latest[i], latest[i - 1]);
    }
    days.forEach((d, i) => {
        d.gunes = Math.max(d.gunes, earliest[i]);
        d.aksam = Math.min(d.aksam, latest[i]);
    });
    if (farNorth) for (let i = middle + 1; i <= end; i++) days[i].aksam = Math.min(days[i].aksam, days[i - 1].aksam);

    const firstGap = days.findIndex(d => d.imsak === null);
    // Next to the pole imsak is missing in winter too, and there is no last day to take the estimate from
    if (firstGap === 0) return days;
    const from = firstGap < 0 ? middle : firstGap;
    let to = middle;
    if (firstGap >= 0) for (let i = days.length - 1; i >= from; i--) if (days[i].imsak === null) { to = i; break; }
    const model = days[firstGap < 0 ? middle : from - 1];
    const night = (d: DayTimes, morning: number) => FULL_DAY + morning - d.aksam;
    // A third of the night until imsak, as a share of the night until sunrise
    const ratio = night(model, model.imsak!) / 3 / night(model, model.gunes);
    const estimates = new Map<number, { imsak: number; yatsi: number }>();
    for (let i = from; i <= to; i++) {
        const d = days[i];
        estimates.set(i, {
            yatsi: d.aksam + ratio * night(d, i > middle ? sunrise[i] : d.gunes),
            imsak: d.gunes - 1.125 * ratio * night(d, d.gunes),
        });
    }
    // On both sides the times pass to the estimates over the days they are within 20 minutes of them
    for (const [inner, step] of [[from, -1], [to, 1]]) {
        for (const [name, sign] of [['yatsi', 1], ['imsak', -1]] as const) {
            const target = estimates.get(inner)![name];
            const start = target - sign * PASSAGE_MINUTES;
            let outer = inner;
            while (outer + step >= 0 && outer + step <= end) {
                const time = days[outer + step][name];
                if (time !== null && sign * (time - start) < 0) break;
                outer += step;
            }
            for (let i = outer; i !== inner; i -= step) days[i][name] = start + ((target - start) * (i - outer)) / (inner - outer);
        }
    }
    estimates.forEach((estimate, i) => Object.assign(days[i], estimate));
    if (farNorth) {
        for (let i = middle + 1; i <= end; i++) {
            const d = days[i];
            const before = days[i - 1];
            d.gunes = Math.max(d.gunes, before.gunes);
            if (i <= to) {
                d.imsak = Math.max(d.imsak!, before.imsak!);
                d.yatsi = Math.min(d.yatsi!, before.yatsi!);
            }
        }
        for (let i = middle - 1; i >= from; i--) {
            days[i].imsak = Math.max(days[i].imsak!, days[i + 1].imsak!);
            days[i].yatsi = Math.min(days[i].yatsi!, days[i + 1].yatsi!);
        }
    }
    return days;
};

const KEPT_YEARS = 8;
const northernYears = new Map<string, DayTimes[]>();

/** The times of one day; null for imsak, yatsı, güneş or akşam where the sun brings none and Diyanet has no estimate */
export const diyanetDay = (at: DiyanetPlace, day: CalendarDay, asrFactor = 1): Record<keyof DayTimes, number | null> => {
    const place = { ...at, country: countryCode(at.country) };
    if (place.lat <= ESTIMATED_FROM) {
        const times = dayTimes(place, day, asrFactor);
        // The five hour rule is about the north; the tables have no place where the sun stays up or down in the south
        if (place.lat > -60) return times;
        const halfDay = hourAngleMinutes(HORIZON * RAD, place.lat * RAD, newcombSun(day).declination);
        return halfDay === null ? { ...times, gunes: null, ikindi: null, aksam: null } : times;
    }
    const key = [place.lat, place.lng, place.country, day.year, asrFactor].join();
    let year = northernYears.get(key);
    if (!year) {
        year = northernYear(place, day.year, asrFactor);
        if (northernYears.size >= KEPT_YEARS) northernYears.delete(northernYears.keys().next().value!);
        northernYears.set(key, year);
    }
    return year[(Date.UTC(day.year, day.month - 1, day.day) - Date.UTC(day.year, 0, 1)) / 86400000];
};
