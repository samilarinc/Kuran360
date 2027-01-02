/** The sun's place in the sky and the times it reaches an altitude. Times are minutes UTC from a chosen day's 00:00. */

export const RAD = Math.PI / 180;
const MINUTES_PER_DAY = 1440;
const DAY_MS = 86400000;
/** Earth's clock runs behind the uniform time of the formulas by this much in the 2020s */
const DELTA_T_SECONDS = 70;
/** Centre of the sun at sunrise and sunset: 34' of refraction and a radius of 16' */
export const HORIZON = -0.833;

export interface CalendarDay {
    year: number;
    /** 1-12 */
    month: number;
    day: number;
}

export interface Sun {
    /** Radians */
    declination: number;
    /** Apparent minus mean solar time, in minutes */
    equationOfTime: number;
}

/** Minutes of a day's 00:00 UTC since 1970 */
export const dayStart = ({ year, month, day }: CalendarDay) => Date.UTC(year, month - 1, day) / 60000;

/** To (-180, 180] */
export const wrapDegrees = (x: number) => x - 360 * Math.ceil((x - 180) / 360);

/** Meeus, Astronomical Algorithms ch. 25 (low accuracy): about a second of time in this century */
export const sunAt = (ms: number): Sun => {
    const t = (ms / DAY_MS + 2440587.5 - 2451545 + DELTA_T_SECONDS / 86400) / 36525;
    const meanLongitude = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
    const anomaly = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * RAD;
    const centre = (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(anomaly)
        + (0.019993 - 0.000101 * t) * Math.sin(2 * anomaly) + 0.000289 * Math.sin(3 * anomaly);
    const node = (125.04 - 1934.136 * t) * RAD;
    const nutation = -0.00478 * Math.sin(node);
    const longitude = (meanLongitude + centre - 0.00569 + nutation) * RAD;
    const obliquity = (23.4392911 - 0.0130042 * t + 0.00256 * Math.cos(node)) * RAD;
    const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude)) / RAD;
    return {
        declination: Math.asin(Math.sin(obliquity) * Math.sin(longitude)),
        equationOfTime: 4 * wrapDegrees(meanLongitude - 0.0057183 - rightAscension + nutation * Math.cos(obliquity)),
    };
};

/** Cosine of the sun's angle from noon at `altitude` (radians); below -1 it stays above that all day, over 1 below it */
const hourAngleCosine = (altitude: number, latitude: number, declination: number) =>
    (Math.sin(altitude) - Math.sin(latitude) * Math.sin(declination)) / (Math.cos(latitude) * Math.cos(declination));
const cosineMinutes = (cosine: number) => (Math.acos(cosine) / RAD) * 4;

/** Minutes between noon and the sun being at `altitude` (radians); null when it stays above or below it all day */
export const hourAngleMinutes = (altitude: number, latitude: number, declination: number) => {
    const cosine = hourAngleCosine(altitude, latitude, declination);
    return Math.abs(cosine) <= 1 ? cosineMinutes(cosine) : null;
};

/** Altitude (radians) at which a stick's shadow is `factor` of its length longer than at noon; null when noon is dark */
export const asrAltitude = (factor: number, latitude: number, declination: number) => {
    const zenith = Math.abs(latitude - declination);
    return zenith < Math.PI / 2 ? Math.atan(1 / (factor + Math.tan(zenith))) : null;
};

/**
 * Days to take off a solar noon reckoned from the longitude so that it falls on the calendar day of a clock `offset`
 * minutes ahead of UTC: next to the date line (Samoa, Tonga) the clock is a day ahead of the longitude.
 */
export const daysAhead = (noon: number, offset: number) => Math.floor((noon + offset) / MINUTES_PER_DAY);

/** One day at one place, in minutes from the calendar day's 00:00 UTC */
export interface SolarDay {
    noon: number;
    /** When the sun passes `altitude` (degrees, or a function of the declination giving radians) before or after noon */
    at: (altitude: number | ((declination: number) => number | null), side: -1 | 1) => number | null;
}

/** `offset`: the place's clock in minutes ahead of UTC around noon */
export const solarDay = (latitude: number, longitude: number, day: CalendarDay, offset: number): SolarDay => {
    const start = dayStart(day);
    const meanNoon = 720 - 4 * longitude;
    const middle = meanNoon - MINUTES_PER_DAY * daysAhead(meanNoon, offset);
    const phi = latitude * RAD;
    const sun = (minutes: number) => sunAt((start + minutes) * 60000);
    let noon = middle;
    for (let i = 0; i < 3; i++) noon = middle - sun(noon).equationOfTime;
    return {
        noon,
        at: (altitude, side) => {
            const cosineOf = (declination: number) => {
                const wanted = typeof altitude === 'number' ? altitude * RAD : altitude(declination);
                return wanted === null ? null : hourAngleCosine(wanted, phi, declination);
            };
            // Whether the sun gets there is asked at noon and at midnight: near midnight its place at noon is half a day old
            const highest = cosineOf(sun(noon).declination);
            const lowest = cosineOf(sun(noon + (side * MINUTES_PER_DAY) / 2).declination);
            if (highest === null || highest > 1 || lowest === null || lowest < -1) return null;
            let time = noon;
            for (let i = 0; i < 8; i++) {
                const { declination, equationOfTime } = sun(time);
                const next = middle + side * cosineMinutes(Math.min(1, Math.max(-1, cosineOf(declination)!))) - equationOfTime;
                const settled = Math.abs(next - time) < 0.0005;
                time = next;
                if (settled) break;
            }
            return time;
        },
    };
};
