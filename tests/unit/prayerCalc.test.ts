import locations from '@/data/locations.json';
import { PRAYER_METHODS, PRAYER_METHOD_IDS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import en from '@/locales/en.json';
import tr from '@/locales/tr.json';
import { PrayerPlace, calcPrayerTimes, calcPrayerTimesNow, shiftDay } from '@/utils/prayerCalc';
import { CalendarDay, RAD, solarDay, sunAt } from '@/utils/solar';
import { isKnownZone, zoneClock, zoneDay, zoneOffset } from '@/utils/timeZones';
import timetables from './fixtures/prayerTimetables.json';

/** Rows of published timetables; scripts/check_prayer_calc.mjs counts the whole of them */

const NAMES: PrayerName[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
const ISTANBUL: PrayerPlace = { lat: 41.0136, lng: 28.955, country: 'TR', zone: 'Europe/Istanbul', height: null };
const BERLIN: PrayerPlace = { lat: 52.52, lng: 13.405, country: 'DE', zone: 'Europe/Berlin', height: null };
const TROMSO: PrayerPlace = { lat: 69.65, lng: 18.956, country: 'NO', zone: 'Europe/Oslo', height: null };
const MAKKAH: PrayerPlace = { lat: 21.4225, lng: 39.8262, country: 'SA', zone: 'Asia/Riyadh', height: null };
const HOUR = 3600000;
const placeOf = (place: Partial<PrayerPlace>) => ({ height: null, country: 'ZZ', ...place }) as PrayerPlace;

const day = (text: string): CalendarDay => {
    const [year, month, date] = text.split('-').map(Number);
    return { year, month, day: date };
};
const clocks = (place: PrayerPlace, date: string, method: PrayerMethodId, asr?: 1 | 2) => {
    const times = calcPrayerTimes(place, day(date), method, asr);
    return NAMES.map(name => (times[name] === null ? '-' : zoneClock(place.zone, times[name]!)));
};
const missing = (place: PrayerPlace, date: string, method: PrayerMethodId) =>
    NAMES.filter((_, i) => clocks(place, date, method)[i] === '-');
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

describe('Diyanet', () => {
    it('gives the table\'s time in every place of Türkiye, at the two times of 2025-2027 nearest to another minute', () => {
        const wrong = locations.flatMap(({ id, lat, lng, height }) => (timetables.turkiye as Record<string, string[]>)[id].filter(row => {
            const [date, name, clock] = row.split(' ');
            const time = calcPrayerTimes({ lat, lng, height, country: 'TR', zone: 'Europe/Istanbul' }, day(date), 'diyanet')[name as PrayerName];
            return time === null || zoneClock('Europe/Istanbul', time) !== clock;
        }).map(row => `${id} ${row}`));
        expect(locations).toHaveLength(862);
        expect(wrong).toEqual([]);
    });

    it.each(timetables.abroad)('gives the tables of $name', ({ rows, ...place }) => {
        // The tables print 00:00 where the far south has no imsak or yatsı
        expect(rows.length).toBeGreaterThan(5);
        const ours = rows.map(row => [row.slice(0, 10), ...clocks(placeOf(place), row.slice(0, 10), 'diyanet').map(c => (c === '-' ? '00:00' : c))].join(' '));
        expect(ours).toEqual(rows);
    });

    it('has the country\'s yatsı angle however the code is written, and no times without one', () => {
        const rome = { lat: 41.89, lng: 12.48, zone: 'Europe/Rome', height: null };
        expect(clocks({ ...rome, country: 'it' }, '2026-06-21', 'diyanet')).toEqual(clocks({ ...rome, country: 'IT' }, '2026-06-21', 'diyanet'));
        for (const country of [undefined, null, '', 'ITA', 'İtalya']) {
            expect(() => calcPrayerTimes({ ...rome, country } as PrayerPlace, day('2026-06-21'), 'diyanet')).toThrow('country');
        }
    });

    it('keeps five hours of day and night in the far north', () => {
        const summer = calcPrayerTimes(TROMSO, day('2027-06-21'), 'diyanet');
        expect(NAMES.every(name => summer[name] !== null)).toBe(true);
        expect((summer.aksam! - summer.gunes!) / HOUR).toBeCloseTo(19, 1);
        const winter = calcPrayerTimes(TROMSO, day('2027-12-21'), 'diyanet');
        expect((winter.aksam! - winter.gunes!) / HOUR).toBeCloseTo(5, 1);
    });
});

describe('the other methods', () => {
    it.each(timetables.methods)('$method: within a minute of the timetable of $label', ({ method, place, rows }) => {
        const far = rows.flatMap(row => {
            const [date, ...wanted] = row.split(' ');
            return clocks(placeOf(place), date, method as PrayerMethodId)
                .filter((clock, i) => wanted[i] !== '-' && !(Math.abs(minutes(clock) - minutes(wanted[i])) <= 1))
                .map(clock => `${row}: ${clock}`);
        });
        expect(far).toEqual([]);
    });

    it.each(timetables.exact)('$method: these days of the timetable of $label to the minute', ({ method, place, rows }) => {
        const ours = rows.map(row => {
            const wanted = row.split(' ').slice(1);
            return [row.slice(0, 10), ...clocks(placeOf(place), row.slice(0, 10), method as PrayerMethodId).map((c, i) => (wanted[i] === '-' ? '-' : c))].join(' ');
        });
        expect(ours).toEqual(rows);
    });

    // From a calculator of its own (Python), for the methods whose institution has no timetable without added minutes
    it.each(timetables.calculated)('$method: as its written rule gives in $label', ({ method, place, rows }) => {
        expect(rows.map(row => [row.slice(0, 10), ...clocks(placeOf(place), row.slice(0, 10), method as PrayerMethodId)].join(' '))).toEqual(rows);
    });

    it('has no time for what the institution doesn\'t print, also when an asr is chosen', () => {
        for (const method of PRAYER_METHOD_IDS) {
            const times = calcPrayerTimes(ISTANBUL, day('2027-04-10'), method, 2);
            expect(NAMES.filter(name => times[name] === null)).toEqual(PRAYER_METHODS[method].missing);
        }
    });

    it('has Najaf\'s asr and isha by the rulings, which its timetable leaves out', () => {
        const najaf = placeOf({ lat: 32, lng: 44.335, zone: 'Asia/Baghdad', country: 'IQ' });
        // From the calculator of its own (Python): the shadow 2/7 longer than at noon, the sun 14° down
        expect(clocks(najaf, '2027-01-02', 'najaf')).toEqual(['05:36', '07:03', '12:07', '13:44', '17:26', '18:17']);
        expect(clocks(najaf, '2027-06-21', 'najaf')).toEqual(['03:17', '04:57', '12:04', '13:44', '19:29', '20:27']);
    });

    it('has no Türkiye Takvimi outside Türkiye, where its caution is not known', () => {
        expect(missing(BERLIN, '2027-01-05', 'turkiyeTakvimi')).toEqual(NAMES);
    });

    it('takes the chosen asr instead of the method\'s own', () => {
        const own = calcPrayerTimes(ISTANBUL, day('2027-01-05'), 'karachi');
        const first = calcPrayerTimes(ISTANBUL, day('2027-01-05'), 'karachi', 1);
        expect(first.ikindi).toBeLessThan(own.ikindi!);
        expect({ ...first, ikindi: null }).toEqual({ ...own, ikindi: null });
        expect(calcPrayerTimes(ISTANBUL, day('2027-01-05'), 'diyanet', 2).ikindi)
            .toBeGreaterThan(calcPrayerTimes(ISTANBUL, day('2027-01-05'), 'diyanet').ikindi!);
    });

    it('has isha two hours after maghrib in Ramadan for Umm al-Qura, on the days the authority has it', () => {
        const gap = (date: CalendarDay) => {
            const times = calcPrayerTimes(MAKKAH, date, 'ummAlQura');
            return (times.yatsi! - times.aksam!) / 60000;
        };
        // First and last day with 120 minutes in the yearly tables of umqserv.kacst.gov.sa
        const ramadans = [['2024-03-11', '2024-04-09'], ['2025-03-01', '2025-03-29'], ['2026-02-18', '2026-03-19'], ['2027-02-08', '2027-03-08'],
            ['2028-01-28', '2028-02-25'], ['2029-01-16', '2029-02-13'], ['2035-11-01', '2035-11-30'], ['2040-09-08', '2040-10-06'], ['2050-05-22', '2050-06-20']];
        for (const [first, last] of ramadans) {
            const gaps = [shiftDay(day(first), -1), day(first), day(last), shiftDay(day(last), 1)].map(gap);
            expect([first, ...gaps]).toEqual([first, 90, 120, 120, 90]);
        }
    });

    it('is null where the sun doesn\'t get there, unless the method says what to do', () => {
        expect(missing(BERLIN, '2027-06-21', 'egypt')).toEqual(['imsak', 'yatsi']);
        const mwl = calcPrayerTimes(BERLIN, day('2027-06-21'), 'mwl');
        expect(mwl.imsak).toBeLessThan(mwl.gunes!);
        expect(mwl.yatsi).toBeGreaterThan(mwl.aksam!);
        // Midnight sun and polar night
        expect(missing(TROMSO, '2027-06-21', 'mwl')).toEqual(['imsak', 'gunes', 'ikindi', 'aksam', 'yatsi']);
        expect(missing(TROMSO, '2027-12-21', 'mwl')).toEqual(['gunes', 'ikindi', 'aksam']);
    });

    it('keeps the times in order up to the next imsak everywhere, without those that cannot be', () => {
        const wrong: string[] = [];
        for (const method of PRAYER_METHOD_IDS.filter(id => id !== 'diyanet' && id !== 'turkiyeTakvimi')) {
            for (const lat of [-78, -67, -60, -52, 0, 47, 50, 55, 58, 61, 64, 65, 66, 67, 68, 70, 78]) {
                const place = placeOf({ lat, lng: 25.4651, zone: 'Africa/Johannesburg' });
                for (let i = 0; i < 365; i += 4) {
                    const date = shiftDay(day('2027-01-01'), i);
                    const today = calcPrayerTimes(place, date, method);
                    const order = [...NAMES.map(name => today[name]), calcPrayerTimes(place, shiftDay(date, 1), method).imsak].filter(time => time !== null);
                    if (order.some((time, n) => n > 0 && time <= order[n - 1])) wrong.push(`${method} ${lat} ${date.month}-${date.day}`);
                }
            }
        }
        expect(wrong).toEqual([]);
        const oulu = placeOf({ lat: 65.0121, lng: 25.4651, zone: 'Europe/Helsinki' });
        expect(missing(oulu, '2027-06-21', 'ummAlQura')).toEqual(['yatsi']);
        expect(missing(oulu, '2027-05-21', 'ummAlQura')).toEqual([]);
    });

    it('has fajr and isha on the first and last day the sun gets that low', () => {
        const paris = (date: string) => solarDay(48.8566, 2.3522, day(date), 120);
        expect(paris('2027-06-12').at(-18, -1)! + 120).toBeCloseTo(118, 0);
        expect(paris('2027-06-13').at(-18, -1)).toBeNull();
    });

    it('has sunset in Bandung by its height', () => {
        expect(locations.filter(({ height }) => !Number.isInteger(height) || height < 0 || height > 2400)).toEqual([]);
        const bandung = { lat: -6.9147, lng: 107.6098, zone: 'Asia/Jakarta', country: 'ID' };
        expect(clocks({ ...bandung, height: 714 }, '2026-02-15', 'kemenag')[4]).toBe('18:21');
        expect(clocks({ ...bandung, height: null }, '2026-02-15', 'kemenag')[4]).toBe('18:16');
    });

    it('has sunrise earlier and sunset later from a height only where the institution does so', () => {
        const at = (method: PrayerMethodId, height: number | null = null) => calcPrayerTimes({ ...MAKKAH, height }, day('2027-03-21'), method);
        for (const method of ['kemenag', 'morocco'] as const) {
            expect(at(method, 1000).gunes).toBeLessThan(at(method).gunes!);
            expect(at(method, 1000).aksam).toBeGreaterThan(at(method).aksam!);
            expect(at(method, 1000).ikindi).toBe(at(method).ikindi);
        }
        expect(at('egypt', 1000)).toEqual(at('egypt'));
    });

    it('has a name and its countries in both languages', () => {
        for (const { prayerMethods } of [tr, en]) {
            expect(Object.keys(prayerMethods.names)).toEqual(PRAYER_METHOD_IDS);
            const used = PRAYER_METHOD_IDS.flatMap(id => [...PRAYER_METHODS[id].countries, ...PRAYER_METHODS[id].alsoUsedIn]);
            expect(Object.keys(prayerMethods.countries).sort()).toEqual([...new Set(used)].sort());
        }
    });
});

describe('days', () => {
    it('go in order over New Year and 29 February', () => {
        expect(shiftDay(day('2028-02-28'), 1)).toEqual(day('2028-02-29'));
        for (const method of ['diyanet', 'egypt'] as const) {
            for (const start of ['2027-12-29', '2028-02-27']) {
                let last = 0;
                for (let i = 0; i < 5; i++) {
                    const date = shiftDay(day(start), i);
                    const times = calcPrayerTimes(ISTANBUL, date, method);
                    expect(zoneDay(ISTANBUL.zone, times.ogle!)).toEqual(date);
                    for (const name of NAMES) {
                        expect(times[name]).toBeGreaterThan(last);
                        last = times[name]!;
                    }
                }
            }
        }
    });

    it('move by an hour when the clock changes, and the sun doesn\'t', () => {
        const before = calcPrayerTimes(BERLIN, day('2027-03-27'), 'diyanet').ogle!;
        const after = calcPrayerTimes(BERLIN, day('2027-03-28'), 'diyanet').ogle!;
        expect(Math.abs(after - before - 24 * HOUR)).toBeLessThanOrEqual(60000);
        expect(Math.abs(minutes(zoneClock(BERLIN.zone, after)) - minutes(zoneClock(BERLIN.zone, before)) - 60)).toBeLessThanOrEqual(1);
    });

    it('have yatsı after midnight in northern summers', () => {
        const times = calcPrayerTimes(placeOf({ lat: 59.91, lng: 10.75, zone: 'Europe/Oslo' }), day('2027-06-21'), 'ummAlQura');
        expect(times.yatsi).toBeGreaterThan(times.aksam!);
        expect(zoneDay('Europe/Oslo', times.yatsi!)).toEqual(day('2027-06-22'));
    });

    it('have noon on the asked date on both sides of the date line', () => {
        const places = [[-13.83, -171.77, 'Pacific/Apia'], [1.87, -157.4, 'Pacific/Kiritimati'], [-21.14, -175.2, 'Pacific/Tongatapu'],
            [-14.28, -170.7, 'Pacific/Pago_Pago'], [-16.8, 179.99, 'Pacific/Fiji'], [-16.8, -179.99, 'Pacific/Fiji'], [64.73, 177.5, 'Asia/Anadyr']] as const;
        for (const [lat, lng, zone] of places) {
            for (const method of ['diyanet', 'mwl'] as const) {
                const times = calcPrayerTimes(placeOf({ lat, lng, zone }), day('2027-03-01'), method);
                expect(zoneDay(zone, times.ogle!)).toEqual(day('2027-03-01'));
                expect(Math.abs(minutes(zoneClock(zone, times.ogle!)) - 720)).toBeLessThan(120);
            }
        }
    });

    it('are longest in December in the south', () => {
        const length = (date: string) => {
            const times = calcPrayerTimes(placeOf({ lat: -37.81, lng: 144.96, zone: 'Australia/Melbourne' }), day(date), 'mwl');
            return (times.aksam! - times.gunes!) / HOUR;
        };
        expect(length('2027-12-21')).toBeGreaterThan(14);
        expect(length('2027-06-21')).toBeLessThan(10);
    });

    it('are the place\'s, not the phone\'s', () => {
        // 1 January 00:30 in İstanbul is still 31 December in Berlin
        const now = Date.UTC(2027, 11, 31, 21, 30);
        expect(calcPrayerTimesNow(ISTANBUL, now, 'diyanet')).toEqual(calcPrayerTimes(ISTANBUL, day('2028-01-01'), 'diyanet'));
        expect(calcPrayerTimesNow(BERLIN, now, 'diyanet')).toEqual(calcPrayerTimes(BERLIN, day('2027-12-31'), 'diyanet'));
    });
});

describe('time zones', () => {
    it('have Türkiye at +3 all year, and Morocco at GMT since 20 September 2026', () => {
        for (const date of ['2021-01-15', '2027-01-15', '2027-07-15', '2040-07-15']) {
            expect(zoneOffset('Europe/Istanbul', Date.parse(date))).toBe(180);
        }
        expect(['2026-09-19', '2026-09-21', '2027-07-01'].map(date => zoneOffset('Africa/Casablanca', Date.parse(date)))).toEqual([60, 0, 0]);
    });

    it('agree with the computer\'s own table', () => {
        for (const zone of ['Europe/Berlin', 'America/New_York', 'Australia/Lord_Howe', 'America/Santiago', 'Asia/Kathmandu']) {
            const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
            for (let ms = Date.UTC(2024, 0, 1); ms < Date.UTC(2029, 0, 1); ms += 5.5 * 24 * HOUR) {
                expect(`${zone} ${ms} ${zoneClock(zone, ms)}`).toBe(`${zone} ${ms} ${format.format(ms)}`);
            }
        }
    });

    it('are known by the old names phones still report', () => {
        const old = { 'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu',
            'Asia/Rangoon': 'Asia/Yangon', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'Asia/Istanbul': 'Europe/Istanbul', 'US/Eastern': 'America/New_York' };
        for (const [name, now] of Object.entries(old)) {
            for (const date of ['2022-01-15', '2027-01-15', '2027-07-15']) expect(zoneOffset(name, Date.parse(date))).toBe(zoneOffset(now, Date.parse(date)));
        }
        const { supportedValuesOf } = Intl as unknown as { supportedValuesOf: (key: string) => string[] };
        expect(supportedValuesOf('timeZone').filter(name => !isKnownZone(name))).toEqual([]);
        expect(['UTC', 'GMT', 'Etc/UTC', 'Etc/GMT-3'].every(isKnownZone)).toBe(true);
    });

    it('are refused when unknown', () => {
        expect(isKnownZone('Europe/Atlantis')).toBe(false);
        expect(() => zoneOffset('Europe/Atlantis', 0)).toThrow('Europe/Atlantis');
    });
});

it('has the sun where Meeus\' example 25.a has it', () => {
    const { declination } = sunAt(Date.UTC(1992, 9, 13) - 70000);
    expect(declination / RAD).toBeCloseTo(-7.78507, 3);
});
