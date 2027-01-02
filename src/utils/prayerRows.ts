import { PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { PrayerTime } from '@/types';
import { diyanetHijriText } from '@/utils/hijriCalendar';
import { dayNumber } from '@/utils/placeTime';
import { AsrFactor, PrayerPlace, calcPrayerTimes } from '@/utils/prayerCalc';
import { zoneOffset } from '@/utils/timeZones';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const NAMES: PrayerName[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];

const pad = (n: number) => String(n).padStart(2, '0');

/** How the times of a place are worked out */
export interface Calculation {
    place: PrayerPlace;
    method: PrayerMethodId;
    /** null: the method's own */
    asrFactor: AsrFactor | null;
}

/** The first and the last day of a record made in `year` */
export const recordDays = (year: number): [Date, Date] => [new Date(year - 1, 11, 31), new Date(year + 2, 0, 31)];

/**
 * The six times of a date in minutes from its midnight on the place's clock, 1440 and over after the next one; null
 * when the method lacks one of them there, or when imsak already comes before midnight: nothing else expects that.
 */
export const dayMinutes = ({ place, method, asrFactor }: Calculation, date: Date): number[] | null => {
    const day = { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
    const times = calcPrayerTimes(place, day, method, asrFactor ?? undefined);
    const midnight = dayNumber(date) * 1440;
    const minutes: number[] = [];
    for (const name of NAMES) {
        const time = times[name];
        if (time === null) return null;
        minutes.push(time / 60000 + zoneOffset(place.zone, time) - midnight);
    }
    return minutes[0] < 0 ? null : minutes;
};

/**
 * The times from `first` to `last`, one row a day, with the text Diyanet's yearly tables have; null when a day lacks
 * one of the six. A time after midnight stays on its day's row, as "24:39".
 */
export const prayerRows = (calculation: Calculation, first: Date, last: Date): PrayerTime[] | null => {
    const rows: PrayerTime[] = [];
    const count = dayNumber(last) - dayNumber(first) + 1;
    for (let i = 0; i < count; i++) {
        const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
        const minutes = dayMinutes(calculation, date);
        if (!minutes) return null;
        const [imsak, gunes, ogle, ikindi, aksam, yatsi] = minutes.map(m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
        const year = date.getFullYear();
        rows.push({
            date_index: dayNumber(date) - Date.UTC(year, 0, 0) / 86400000,
            miladi: `${pad(date.getDate())} ${MONTHS[date.getMonth()]} ${year} ${WEEKDAYS[date.getDay()]}`,
            hicri: diyanetHijriText(date),
            imsak, gunes, ogle, ikindi, aksam, yatsi,
        });
    }
    return rows;
};
