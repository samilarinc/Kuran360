import en from '@/locales/en.json';
import tr from '@/locales/tr.json';
import { PRAYER_METHODS, PRAYER_METHOD_IDS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { methodsAt, suggestedMethod } from '@/utils/methodChoice';
import { ComparedMethod, compareMethods, loadMethodOptions, orderMethods, prayerMargin, prayerRule, sortByTime, timeLine } from '@/utils/methodComparison';
import { AsrFactor, PrayerPlace, calcPrayerTimes } from '@/utils/prayerCalc';
import { skyColor, sunAltitude } from '@/utils/sky';
import { zoneClock } from '@/utils/timeZones';

const PLACES = {
    istanbul: { lat: 41.01, lng: 28.95, country: 'TR', zone: 'Europe/Istanbul', height: 40 },
    cairo: { lat: 30.06, lng: 31.25, country: 'EG', zone: 'Africa/Cairo', height: 23 },
    tehran: { lat: 35.69, lng: 51.42, country: 'IR', zone: 'Asia/Tehran', height: 1180 },
    berlin: { lat: 52.52, lng: 13.41, country: 'DE', zone: 'Europe/Berlin', height: 40 },
    tromso: { lat: 69.65, lng: 18.96, country: 'NO', zone: 'Europe/Oslo', height: 10 },
    auckland: { lat: -36.85, lng: 174.76, country: 'NZ', zone: 'Pacific/Auckland', height: 20 },
} satisfies Record<string, PrayerPlace>;
const PRAYERS: PrayerName[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
const WINTER = { year: 2027, month: 1, day: 2 };
const SUMMER = { year: 2027, month: 6, day: 21 };
const byMethod = (place: PrayerPlace, day: typeof WINTER, id: PrayerMethodId): ComparedMethod => ({ id, times: calcPrayerTimes(place, day, id) });
const rules = (place: PrayerPlace, day: typeof WINTER, id: PrayerMethodId, asrFactor: AsrFactor | null = null) =>
    PRAYERS.map(prayer => prayerRule(place, byMethod(place, day, id), prayer, asrFactor).kind);

describe('the list of methods', () => {
    it.each(Object.entries(PLACES))('is the one methodsAt gives, with the country\'s own method first and the impossible last (%s)', async (_name, place) => {
        const options = await loadMethodOptions(place, null, () => false);
        expect(options).toEqual(methodsAt(place));
        const { local, ordered } = orderMethods(options!, place.country);
        expect(local).toBe(suggestedMethod(place));
        if (local) expect(ordered[0].id).toBe(local);
        expect(ordered.map(({ id }) => id).sort()).toEqual([...PRAYER_METHOD_IDS].sort());
        const firstProblem = ordered.findIndex(({ problem }) => problem);
        expect(ordered.slice(firstProblem).every(({ problem }) => problem)).toBe(true);
    });

    it('stops when the screen has closed', async () => {
        expect(await loadMethodOptions(PLACES.berlin, null, () => true)).toBeNull();
    });

    it('has a name for every method and a text for every country in both languages', () => {
        for (const { prayerMethods } of [tr, en]) {
            const { names, countries, usedHere } = prayerMethods as unknown as Record<string, Record<string, string>>;
            for (const id of PRAYER_METHOD_IDS) {
                expect(names[id]).toBeTruthy();
                // A method without all six times is never offered as the country's own
                const offered = PRAYER_METHODS[id].missing.length === 0;
                for (const code of PRAYER_METHODS[id].countries) expect([code, !!countries[code], !!usedHere[code]]).toEqual([code, true, offered]);
                for (const code of PRAYER_METHODS[id].alsoUsedIn) expect([code, !!countries[code]]).toEqual([code, true]);
            }
        }
    });
});

describe('the comparison', () => {
    it('has Tehran and Najaf, and Türkiye Takvimi only in Türkiye', () => {
        const ids = (place: PrayerPlace) => compareMethods(place, WINTER, null).map(({ id }) => id);
        expect(ids(PLACES.istanbul)).toEqual(PRAYER_METHOD_IDS);
        expect(ids(PLACES.cairo)).toEqual(PRAYER_METHOD_IDS.filter(id => id !== 'turkiyeTakvimi'));
    });

    it('takes the user\'s ikindi for every method that has one', () => {
        for (const factor of [1, 2] as const) {
            for (const method of compareMethods(PLACES.istanbul, WINTER, factor)) {
                expect(method.times).toEqual(calcPrayerTimes(PLACES.istanbul, WINTER, method.id, factor));
                const has = !PRAYER_METHODS[method.id].missing.includes('ikindi');
                expect([method.id, method.times.ikindi !== null]).toEqual([method.id, has]);
                expect(prayerRule(PLACES.istanbul, method, 'ikindi', factor).kind).toBe(!has ? 'notPrinted' : factor === 2 ? 'shadowTwice' : 'shadowOnce');
            }
        }
    });

    it('goes from the earliest to the latest, then to those without the prayer', () => {
        const sorted = sortByTime(compareMethods(PLACES.cairo, WINTER, null), 'yatsi', 'egypt');
        const times = sorted.map(({ times: all }) => all.yatsi);
        const known = times.filter(time => time !== null);
        expect(known).toEqual([...known].sort((a, b) => a - b));
        expect(times.slice(known.length)).toEqual([null]);
        const same = sorted.filter(({ times: all }) => all.yatsi === sorted.find(({ id }) => id === 'egypt')!.times.yatsi);
        expect(same[0].id).toBe('egypt');
    });

    it.each(Object.entries(PLACES))('keeps every time on the line, and round hours of the place\'s clock on its ticks (%s)', (_name, place) => {
        for (const day of [WINTER, SUMMER]) {
            const methods = compareMethods(place, day, null);
            for (const prayer of PRAYERS) {
                const times = methods.map(method => method.times[prayer]);
                const line = timeLine(place, times, 5);
                if (!line) {
                    expect(times.every(time => time === null)).toBe(true);
                    continue;
                }
                for (const time of times) if (time !== null) expect(time > line.from && time < line.to).toBe(true);
                expect(line.ticks.length).toBeLessThanOrEqual(6);
                for (const tick of line.ticks) expect(Number(zoneClock(place.zone, tick).slice(3)) % 5).toBe(0);
            }
        }
    });

    it('has no line without a time', () => {
        expect(timeLine(PLACES.berlin, [null, null], 5)).toBeNull();
    });
});

describe('the sky', () => {
    it('has the sun on the horizon at sunrise, and high at noon', () => {
        const { gunes, ogle } = calcPrayerTimes(PLACES.cairo, WINTER, 'egypt');
        expect(sunAltitude(30.06, 31.25, gunes!)).toBeCloseTo(-0.8, 0);
        expect(sunAltitude(30.06, 31.25, ogle!)).toBeCloseTo(90 - 30.06 - 22.9, 0);
    });

    it('goes from night to day', () => {
        expect(skyColor(-50)).toBe('#0B1A15');
        expect(skyColor(-20)).toBe('#0B1A15');
        expect(skyColor(3)).toBe('#f4d193');
        expect(skyColor(85)).toBe('#C2E2DD');
    });
});

describe('the rules', () => {
    it('are the stated ones wherever the night is dark', () => {
        for (const place of [PLACES.istanbul, PLACES.cairo, PLACES.tehran, PLACES.auckland]) {
            for (let month = 1; month <= 12; month++) {
                for (const { id } of compareMethods(place, { ...WINTER, month }, null)) {
                    const { missing, maghribAngle, ishaMinutes, asrFactor } = PRAYER_METHODS[id];
                    const expected = [
                        'sunBelow', 'sunrise', 'noon', asrFactor === 2 ? 'shadowTwice' : asrFactor === 1 ? 'shadowOnce' : 'shadowTwoSevenths', maghribAngle === null ? 'sunset' : 'sunBelow',
                        ishaMinutes ? 'afterMaghrib' : 'sunBelow',
                    ].map((kind, i) => (missing.includes(PRAYERS[i]) ? 'notPrinted' : kind));
                    expect([id, month, ...rules(place, { ...WINTER, month }, id)]).toEqual([id, month, ...expected]);
                }
            }
        }
    });

    it('say when a short night is shared out instead, and when a prayer has no time', () => {
        expect(rules(PLACES.berlin, SUMMER, 'diyanet')).toEqual(['nightShare', 'sunrise', 'noon', 'shadowOnce', 'sunset', 'nightShare']);
        expect(rules(PLACES.berlin, SUMMER, 'mwl')[5]).toBe('nightShare');
        expect(rules(PLACES.berlin, SUMMER, 'karachi')[0]).toBe('notToday');
        expect(rules(PLACES.tromso, SUMMER, 'diyanet')[1]).toBe('shortestDay');
    });

    it('say that ikindi is at öğle when the sun stays down', () => {
        expect(rules(PLACES.tromso, WINTER, 'diyanet')[3]).toBe('noShadow');
        expect(rules(PLACES.tromso, WINTER, 'diyanet', 2)[3]).toBe('noShadow');
        expect(rules(PLACES.tromso, SUMMER, 'diyanet')[3]).toBe('shadowOnce');
    });

    it('give Diyanet\'s yatsı the angle it has at the place, and the user\'s ikindi', () => {
        const angle = (place: PrayerPlace) => prayerRule(place, byMethod(place, WINTER, 'diyanet'), 'yatsi', null);
        expect(angle(PLACES.istanbul)).toEqual({ kind: 'sunBelow', angle: 17 });
        expect(angle(PLACES.berlin)).toEqual({ kind: 'sunBelow', angle: 16 });
        expect(rules(PLACES.istanbul, WINTER, 'diyanet', 2)[3]).toBe('shadowTwice');
    });

    it('have their margins in whole minutes', () => {
        expect(PRAYERS.map(prayer => prayerMargin('diyanet', prayer))).toEqual([0, 7, 5, 4, 7, 0]);
        expect(prayerMargin('turkiyeTakvimi', 'aksam')).toBe('temkin');
    });
});
