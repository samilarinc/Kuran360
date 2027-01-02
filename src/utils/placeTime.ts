import { zoneOffset } from '@/utils/timeZones';

/** The clock of the place the prayer times are for, which need not be the phone's */

const TURKIYE = 'Europe/Istanbul';
/** What phones call the time zone of Türkiye */
const TURKISH_ZONES = [TURKIYE, 'Asia/Istanbul', 'Turkey'];
const ZONE_NAME_MAX_AGE_MS = 60_000;
let phoneZone = { name: '', offset: NaN, at: 0 };

const phoneZoneName = () => {
    const at = Date.now();
    const offset = new Date(at).getTimezoneOffset();
    // Asking is slow, and a year of times asks thousands of times
    if (offset !== phoneZone.offset || Math.abs(at - phoneZone.at) > ZONE_NAME_MAX_AGE_MS) {
        phoneZone = { name: Intl.DateTimeFormat().resolvedOptions().timeZone, offset, at };
    }
    return phoneZone.name;
};

/**
 * Minutes the place's clock is ahead of UTC at an instant. In Türkiye it is the phone's own clock: an old phone still goes
 * back to UTC+2 in winter, and its owner sets it an hour ahead by hand, so that it shows the right time at a wrong instant.
 */
export const placeOffset = (zone: string, ms: number) => {
    const offset = zoneOffset(zone, ms);
    const own = -new Date(ms).getTimezoneOffset();
    return zone === TURKIYE && own !== offset && TURKISH_ZONES.includes(phoneZoneName()) ? own : offset;
};

/** Whole days since 1970 of a local date */
export const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

/** A Date whose own (local) fields read what the place's calendar and clock show at `now`; not an instant */
export const placeNow = (zone: string, now = new Date()) => {
    const local = new Date(now.getTime() + placeOffset(zone, now.getTime()) * 60000);
    return new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds());
};

/** The instant a row's time comes on the place's `date`; hours of 24 and over are the next day's */
export const placeInstant = (zone: string, date: Date, hhmm: string) => {
    const [hours, minutes] = hhmm.split(':').map(Number);
    const clock = (dayNumber(date) * 1440 + hours * 60 + minutes) * 60000;
    // The first guess can be on the other side of a clock change
    const near = clock - placeOffset(zone, clock) * 60000;
    return new Date(clock - placeOffset(zone, near) * 60000);
};

/** "00:39" for a row's "24:39" */
export const shownTime = (hhmm: string) => {
    const hours = Number(hhmm.slice(0, 2));
    return hours < 24 ? hhmm : String(hours - 24).padStart(2, '0') + hhmm.slice(2);
};
