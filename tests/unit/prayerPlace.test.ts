import type { AppSettings, PrayerTime } from '@/types';
import type { PrayerLocation } from '@/services/prayerTimes';
import timetables from './fixtures/prayerTimetables.json';

/** The phone is in Istanbul (jest.config.js); the times wanted are Diyanet's own, from its yearly tables */

const mockStore = new Map<string, string>();
const mockNative = {
    setWidgetData: jest.fn(async (_json: string) => { }), stop: jest.fn(async () => { }), start: jest.fn(async (_json: string) => { }),
    getMissedPrayers: () => [], markPrayed: jest.fn(),
};
const mockLocation = {
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: async () => ({ granted: true }),
    requestForegroundPermissionsAsync: async () => ({ granted: true }),
    getLastKnownPositionAsync: jest.fn(),
    reverseGeocodeAsync: jest.fn(),
};
let mockListStored = false;
let mockInstants = false;

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => mockLocation);
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///docs/',
    getInfoAsync: async () => ({ exists: mockListStored }),
    readAsStringAsync: async () => require('fs').readFileSync(require('path').join(__dirname, '../../public/cities/1.json'), 'utf8'),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
    getAllKeys: async () => [...mockStore.keys()],
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'tr', t: (key: string) => key } }));
jest.mock('@/constants/nativeFeatures', () => ({ HAS_VC56_NATIVE: true, get HAS_INSTANTS_NATIVE() { return mockInstants; } }));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: mockNative }));

const prayers = () => require('@/services/prayerTimes') as typeof import('@/services/prayerTimes');
const places = () => require('@/services/prayerPlace') as typeof import('@/services/prayerPlace');
const methods = () => require('@/utils/methodChoice') as typeof import('@/utils/methodChoice');
const time = () => require('@/utils/placeTime') as typeof import('@/utils/placeTime');

const at = (name: string): PrayerLocation => {
    const { lat, lng, country, zone } = timetables.abroad.find(place => place.name === name)!;
    return prayers().worldLocation({ name, region: null, lat, lng, country, zone, height: null });
};
const somewhere = (lat: number, lng: number, country: string, zone: string) =>
    prayers().worldLocation({ name: 'x', region: null, lat, lng, country, zone, height: null });
const shown = (row: PrayerTime) => prayers().PRAYER_KEYS.map(key => time().shownTime(row[key])).join(' ');

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-06-01T12:00:00Z'));
    mockStore.clear();
    mockListStored = false;
    mockInstants = false;
});
afterEach(() => jest.useRealTimers());

describe('the setting', () => {
    const setting = (prayerLocation: AppSettings['prayerLocation'], rest: Partial<AppSettings> = {}) =>
        places().chosenPrayerLocation({ prayerLocation, prayerMethod: 'diyanet', asrFactor: null, ...rest });

    it('keeps the last place in Türkiye for older versions, and the world place whole', () => {
        const { prayerLocationSetting } = places();
        const ankara = prayers().findPrayerLocation('9206');
        const berlin = at('BERLIN');
        const saved = prayerLocationSetting(berlin, prayerLocationSetting(ankara, undefined));
        expect(saved).toMatchObject({ id: '9206', cityName: 'Ankara', world: { name: 'BERLIN', country: 'DE', zone: 'Europe/Berlin' } });
        expect(setting(saved)).toMatchObject({ ...berlin, method: 'diyanet', asrFactor: null });
        // From one world place to the next, and back
        expect(prayerLocationSetting(at('LONDON'), saved)).toMatchObject({ id: '9206', world: { name: 'LONDON' } });
        expect(prayerLocationSetting(ankara, saved).world).toBeNull();
    });

    it('follows an older version that picked another place since', () => {
        const saved = places().prayerLocationSetting(at('BERLIN'), undefined);
        // Firestore merges the older version's { id, cityName, districtName } into the stored map
        expect(setting({ ...saved, id: '9206', cityName: 'Ankara' })).toMatchObject({ cityName: 'Ankara', country: 'TR' });
    });

    it('falls back for a zone or a method this version does not know', () => {
        const saved = places().prayerLocationSetting({ ...at('BERLIN'), zone: 'Mars/Olympus' }, undefined);
        expect(setting(saved, { prayerMethod: 'later' as any, asrFactor: 3 as any })).toMatchObject({ id: '9541', method: 'diyanet', asrFactor: null });
    });
});

describe('the record abroad', () => {
    it.each(timetables.abroad.filter(({ name }) => name !== 'USHUAIA').map(({ name }) => name))('has Diyanet\'s times of %s', async name => {
        const { fetchPrayerTimes, findPrayerDay } = prayers();
        const times = await fetchPrayerTimes(at(name));
        const wanted = timetables.abroad.find(place => place.name === name)!.rows;
        for (const row of wanted.filter(text => text.startsWith('2027'))) {
            const [year, month, day] = row.slice(0, 10).split('-').map(Number);
            expect(`${row.slice(0, 10)} ${shown(findPrayerDay(times, new Date(year, month - 1, day))!)}`).toBe(row);
        }
    });

    it('depends on the method and the shadow length', async () => {
        const { fetchPrayerTimes, fetchUsedMethod } = prayers();
        const berlin = at('BERLIN');
        const diyanet = await fetchPrayerTimes(berlin);
        const hanafi = await fetchPrayerTimes({ ...berlin, asrFactor: 2 });
        expect(hanafi[10].ikindi > diyanet[10].ikindi).toBe(true);
        expect(hanafi[10].aksam).toBe(diyanet[10].aksam);
        const mwl = { ...berlin, method: 'ummAlQura' as const };
        expect((await fetchPrayerTimes(mwl))[10].yatsi).not.toBe(diyanet[10].yatsi);
        expect(await fetchUsedMethod(mwl)).toBe('ummAlQura');
    });

    it('is by Diyanet\'s method where the chosen one can\'t be used, and by the league\'s where Diyanet has no night', async () => {
        const { fetchPrayerTimes, fetchUsedMethod } = prayers();
        const berlin = { ...at('BERLIN'), method: 'egypt' as const };
        expect(await fetchUsedMethod(berlin)).toBe('diyanet');
        const ushuaia = at('USHUAIA');
        expect(await fetchUsedMethod(ushuaia)).toBe('mwl');
        expect((await fetchPrayerTimes(ushuaia)).every(row => /^(\d\d:\d\d ?){6}$/.test(shown(row)))).toBe(true);
    });

    it('turns with the year of the place', async () => {
        jest.setSystemTime(new Date('2027-12-31T12:00:00Z'));
        const { fetchPrayerTimes } = prayers();
        expect((await fetchPrayerTimes(at('APIA')))[0].miladi).toContain('31 Aralık 2027');
        expect((await fetchPrayerTimes(at('BERLIN')))[0].miladi).toContain('31 Aralık 2026');
    });
});

describe('the methods of a place', () => {
    const problems = (place: PrayerLocation) => Object.fromEntries(methods().methodsAt(place).map(({ id, problem }) => [id, problem]));

    it('say why one can\'t be chosen', () => {
        expect(problems(prayers().findPrayerLocation())).toMatchObject({ diyanet: null, turkiyeTakvimi: null, egypt: null, tehran: 'timesMissing', najaf: 'timesMissing' });
        expect(problems(at('BERLIN'))).toMatchObject({ diyanet: null, mwl: null, turkiyeTakvimi: 'turkiyeOnly', egypt: 'noNight', karachi: 'noNight' });
        expect(problems(at('USHUAIA'))).toMatchObject({ diyanet: 'noNight', mwl: null });
    });

    it('agree with the record for every method', async () => {
        const { fetchUsedMethod } = prayers();
        for (const name of ['BERLIN', 'MIAMI', 'USHUAIA', 'DUNEDIN', 'HELSINKI']) {
            for (const [method, problem] of Object.entries(problems(at(name)))) {
                const used = await fetchUsedMethod({ ...at(name), method: method as any });
                expect([name, method, used === method]).toEqual([name, method, problem === null]);
            }
        }
    });

    it('include the country\'s own to suggest, if it can be used', () => {
        const { suggestedMethod } = methods();
        expect(suggestedMethod(at('MIAMI'))).toBe('isna');
        expect(suggestedMethod(at('BERLIN'))).toBe('diyanet');
        expect(suggestedMethod(at('ANCHORAGE'))).toBeNull();
        expect(suggestedMethod(at('SINGAPORE'))).toBeNull();
        expect(suggestedMethod(somewhere(35.69, 51.42, 'IR', 'Asia/Tehran'))).toBeNull();
    });
});

describe('now, on the place\'s clock', () => {
    const statusAt = async (name: string, instant: string) => {
        const { fetchPrayerTimes, getPrayerStatus } = prayers();
        const place = at(name);
        return getPrayerStatus(await fetchPrayerTimes(place), new Date(instant), place.zone)!;
    };

    it('is the place\'s day and prayer', async () => {
        // 08:30 on the 10th in Istanbul, 19:30 on the 9th in Honolulu
        const status = await statusAt('HONOLULU', '2027-06-10T05:30:00Z');
        expect(status).toMatchObject({ currentTime: '19:20', nextTime: '20:27', nextAt: new Date('2027-06-10T06:27:00Z') });
        expect(status.date.getDate()).toBe(9);
    });

    it('stays on the evening\'s row until a yatsı after midnight', async () => {
        // Anchorage is at UTC-8: akşam 23:25 on 1 June, yatsı 00:21
        const before = await statusAt('ANCHORAGE', '2027-06-02T08:00:00Z');
        expect(before).toMatchObject({ currentIndex: 4, nextIndex: 5, nextTime: '24:21', nextAt: new Date('2027-06-02T08:21:00Z') });
        expect(before.date.getDate()).toBe(1);
        expect(before.times.filter(t => t <= new Date('2027-06-02T08:00:00Z'))).toHaveLength(5);
        const after = await statusAt('ANCHORAGE', '2027-06-02T08:30:00Z');
        expect(after).toMatchObject({ currentIndex: 5, currentTime: '24:21', nextIndex: 0, nextTime: '03:36', nextAt: new Date('2027-06-02T11:36:00Z') });
        expect([after.date.getDate(), after.currentDate.getDate()]).toEqual([2, 1]);
        expect(after.times.every(t => t > new Date('2027-06-02T08:30:00Z'))).toBe(true);
    });

    it('keeps a prayer after midnight on its own day for the reminder', async () => {
        const { fetchPrayerTimes } = prayers();
        const { endingPrayer } = require('@/services/prayerReminder') as typeof import('@/services/prayerReminder');
        const place = at('ANCHORAGE');
        const times = await fetchPrayerTimes(place);
        expect(endingPrayer(times, new Date('2027-06-02T08:00:00Z'), place.zone)).toMatchObject({ id: '2027-06-01:4', minutes: 21, startsAt: '23:25', endsAt: '00:21' });
        expect(endingPrayer(times, new Date('2027-06-02T11:30:00Z'), place.zone)).toMatchObject({ id: '2027-06-01:5', startsAt: '00:21', endsAt: '03:36' });
    });

    it('counts a fast by the place', async () => {
        const { fetchPrayerTimes, nextFastMeal } = prayers();
        const place = at('ANCHORAGE');
        const times = await fetchPrayerTimes(place);
        expect(nextFastMeal(times, new Date('2027-06-02T07:00:00Z'), place.zone)).toMatchObject({ kind: 'iftar', at: new Date('2027-06-02T07:25:00Z') });
        expect(nextFastMeal(times, new Date('2027-06-02T07:30:00Z'), place.zone)).toMatchObject({ kind: 'sahur', at: new Date('2027-06-02T11:36:00Z') });
    });

    it('finds the instant of every row again, also around clock changes', async () => {
        const { fetchPrayerTimes, PRAYER_KEYS } = prayers();
        const { placeInstant } = time();
        const { calcPrayerTimes } = require('@/utils/prayerCalc') as typeof import('@/utils/prayerCalc');
        for (const name of ['BERLIN', 'ANCHORAGE', 'DUNEDIN', 'TORONTO', 'NUKUALOFA']) {
            const place = at(name);
            const rows = await fetchPrayerTimes(place);
            const wrong = rows.slice(1, 366).flatMap((row, i) => {
                const date = new Date(2027, 0, 1 + i);
                const times = calcPrayerTimes(place, { year: 2027, month: date.getMonth() + 1, day: date.getDate() }, 'diyanet');
                return PRAYER_KEYS.filter(key => placeInstant(place.zone, date, row[key]).getTime() !== times[key]).map(key => `${row.miladi} ${key}`);
            });
            expect(wrong).toEqual([]);
        }
    });
});

describe('an old phone in Türkiye, still on UTC+2 and set an hour ahead by hand', () => {
    let phoneZone: string;
    beforeEach(() => {
        phoneZone = 'Europe/Istanbul';
        jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-120);
        const { resolvedOptions } = Intl.DateTimeFormat.prototype;
        jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
            return { ...resolvedOptions.call(this), timeZone: phoneZone };
        });
    });
    afterEach(() => jest.restoreAllMocks());

    it('goes by the phone\'s clock in Türkiye, and there only', () => {
        const { placeInstant, placeNow, placeOffset } = time();
        // The phone shows 13:00 at what it takes for 11:00 UTC
        const now = new Date('2027-01-02T11:00:00Z');
        expect(placeNow('Europe/Istanbul', now).getHours()).toBe(13);
        expect(placeInstant('Europe/Istanbul', new Date(2027, 0, 2), '13:13')).toEqual(new Date('2027-01-02T11:13:00Z'));
        expect(placeOffset('Europe/Berlin', now.getTime())).toBe(60);
        expect(placeOffset('Asia/Riyadh', now.getTime())).toBe(180);
    });

    it('sends the native side the instants of the phone\'s clock', async () => {
        mockInstants = true;
        jest.setSystemTime(new Date('2027-01-02T11:00:00Z'));
        const { syncPrayerNotifications, findPrayerLocation } = prayers();
        await syncPrayerNotifications(findPrayerLocation(), ((key: string) => key) as any, 'tr');
        const { days } = JSON.parse(mockNative.setWidgetData.mock.calls.at(-1)![0]);
        expect(days[1].date).toBe('2027-01-02');
        expect(new Date(days[1].at[2]).toISOString().slice(0, 16)).toBe(`2027-01-02T${Number(days[1].times[2].slice(0, 2)) - 2}${days[1].times[2].slice(2)}`);
    });

    it('means nothing on a phone that is somewhere else', () => {
        phoneZone = 'Europe/Athens';
        expect(time().placeOffset('Europe/Istanbul', Date.parse('2027-01-02T11:00:00Z'))).toBe(180);
    });
});

describe('what native code gets', () => {
    const sync = async (name: string, now: string, country = at(name).country) => {
        jest.setSystemTime(new Date(now));
        const { syncPrayerNotifications } = prayers();
        await syncPrayerNotifications({ ...at(name), country }, ((key: string) => key) as any, 'tr');
        return {
            days: JSON.parse(mockNative.setWidgetData.mock.calls.at(-1)![0]).days as { date: string; times: string[]; at?: number[] }[],
            config: JSON.parse(mockNative.start.mock.calls.at(-1)![0]),
        };
    };

    it('is on the phone\'s clock, an hour or two ahead', async () => {
        const berlin = await sync('BERLIN', '2027-06-21T10:00:00Z');
        expect(berlin.days).toHaveLength(397);
        expect(berlin.days[1]).toMatchObject({ date: '2027-06-21', times: ['04:15', '05:36', '14:13', '18:37', '22:40', '23:52'] });
        const london = await sync('LONDON', '2027-06-21T10:00:00Z');
        expect(london.days[1]).toMatchObject({ date: '2027-06-21', times: ['05:08', '06:36', '15:07', '19:29', '23:28', '24:47'] });
    });

    it('has no day of a place whose day lies on two of the phone\'s', async () => {
        const { days, config } = await sync('HONOLULU', '2027-06-21T10:00:00Z');
        expect(days).toEqual([]);
        // Reminders for kandil nights and bayrams are instants: they still come
        expect(config.reminders.length).toBeGreaterThan(0);
        expect(await prayers().canNotifyFor(at('HONOLULU'))).toBe(false);
        expect(await prayers().canNotifyFor(at('BERLIN'))).toBe(true);
    });

    it('is not enough for an older build at a yatsı after the phone\'s midnight', async () => {
        const { notifyProblem } = prayers();
        jest.setSystemTime(new Date('2027-06-21T10:00:00Z'));
        expect(await notifyProblem(at('HONOLULU'))).toBe('tooFar');
        expect(await notifyProblem(at('LONDON'))).toBe('lateYatsi');
        expect(await notifyProblem(at('BERLIN'))).toBeNull();
        jest.setSystemTime(new Date('2027-01-21T10:00:00Z'));
        expect(await notifyProblem(at('LONDON'))).toBeNull();
        mockInstants = true;
        expect(await prayers().notifyProblem(at('HONOLULU'))).toBeNull();
    });

    it('keeps the own clock of a place in Türkiye that far away, as before the places abroad', async () => {
        const { days } = await sync('HONOLULU', '2027-06-21T10:00:00Z', 'TR');
        expect(days).toHaveLength(397);
        const { PRAYER_KEYS, fetchPrayerTimes, findPrayerDay } = prayers();
        const row = findPrayerDay(await fetchPrayerTimes({ ...at('HONOLULU'), country: 'TR' }), new Date(2027, 5, 21))!;
        expect(days[1]).toMatchObject({ date: '2027-06-21', times: PRAYER_KEYS.map(key => row[key]) });
        expect(await prayers().canNotifyFor({ ...at('HONOLULU'), country: 'TR' })).toBe(true);
    });

    it('is the place\'s own clock and the instants for builds that read them', async () => {
        mockInstants = true;
        // 00:10 in Anchorage, where the 1st's yatsı is still to come
        const { days, config } = await sync('ANCHORAGE', '2027-06-02T08:10:00Z');
        expect(days).toHaveLength(397);
        expect(days[0]).toMatchObject({ date: '2027-06-01', times: expect.arrayContaining(['23:25', '24:21']) });
        expect(days[0].at!.slice(4)).toEqual([Date.parse('2027-06-02T07:25:00Z'), Date.parse('2027-06-02T08:21:00Z')]);
        expect(await prayers().canNotifyFor(at('HONOLULU'))).toBe(true);
        // A night's reminder comes when it begins there
        const akshams = new Set(days.map(day => day.at![4]));
        expect(config.reminders.some((reminder: { at: number }) => akshams.has(reminder.at))).toBe(true);
    });
});

describe('a place whose Diyanet table is for a point far away', () => {
    it('is by that point for Diyanet, and by the town for every other method', async () => {
        const { PRAYER_LOCATIONS } = prayers();
        const { prayerRows } = require('@/utils/prayerRows') as typeof import('@/utils/prayerRows');
        const acipayam = PRAYER_LOCATIONS.find(l => l.districtName === 'Acipayam')!;
        const { town, ...table } = acipayam;
        expect(PRAYER_LOCATIONS.filter(l => l.town).map(l => l.districtName)).toEqual(['Acipayam', 'Beylikduzu', 'Kartepe']);
        const rows = (place: PrayerLocation, method: 'diyanet' | 'mwl' | 'turkiyeTakvimi') =>
            prayerRows({ place, method, asrFactor: null }, new Date(2027, 5, 1), new Date(2027, 5, 3));
        expect(rows(acipayam, 'diyanet')).toEqual(rows(table, 'diyanet'));
        for (const method of ['mwl', 'turkiyeTakvimi'] as const) {
            expect(rows(acipayam, method)).toEqual(rows({ ...table, ...town }, method));
            expect(rows(acipayam, method)).not.toEqual(rows(table, method));
        }
        expect((await prayers().fetchPrayerTimes({ ...acipayam, method: 'mwl' })).slice(152, 155)).toEqual(rows(acipayam, 'mwl'));
    });
});

describe('finding a place abroad', () => {
    const stand = (latitude: number, longitude: number, address: object) => {
        mockLocation.getLastKnownPositionAsync.mockResolvedValue({ coords: { latitude, longitude } });
        mockLocation.reverseGeocodeAsync.mockResolvedValue([address]);
    };
    const detect = async () => {
        const result = await prayers().detectPrayerLocation();
        return result.status === 'found' ? result.location : result.status;
    };

    it('takes the nearest city of the list', async () => {
        mockListStored = true;
        stand(52.5, 13.4, { isoCountryCode: 'DE', region: 'Berlin', city: 'Berlin' });
        expect(await detect()).toMatchObject({ cityName: 'Berlin', country: 'DE', zone: 'Europe/Berlin', height: expect.any(Number) });
    });

    it('takes the point itself to a kilometre far from any city, on the clock of the nearest', async () => {
        mockListStored = true;
        stand(22.71234, 54.01234, { isoCountryCode: 'AE', region: 'Abu Dabi', city: 'Çöl' });
        expect(await detect()).toMatchObject({ cityName: 'Çöl', lat: 22.71, lng: 54.01, country: 'AE', zone: 'Asia/Dubai' });
    });

    it('keeps the old place while the list cannot be had, and looks again at the next chance', async () => {
        // Just landed in Dubai, the phone still on Istanbul's clock
        stand(25.2, 55.27, { isoCountryCode: 'AE', region: 'Dubai', city: 'Dubai' });
        const { checkTravelLocation, findPrayerLocation } = prayers();
        await expect(detect()).rejects.toThrow();
        await expect(checkTravelLocation(findPrayerLocation())).rejects.toThrow();
        expect(mockStore.size).toBe(0);
        mockListStored = true;
        expect(await checkTravelLocation(findPrayerLocation())).toMatchObject({ country: 'AE', zone: 'Asia/Dubai', height: expect.any(Number) });
    });

    it.each([
        ['CY', 'Girne'], [null, 'Girne'], ['TR', 'Güzelyurt'],
    ])('is in Cyprus whatever the geocoder says (%s, %s)', async (isoCountryCode, city) => {
        mockListStored = true;
        stand(35.33, 33.32, { isoCountryCode, region: 'Kuzey Kıbrıs', city });
        expect(await detect()).toMatchObject({ cityName: 'Girne', country: 'CY', zone: 'Asia/Famagusta' });
    });

    it('goes on by province at the border of Türkiye', async () => {
        mockListStored = true;
        stand(41.68, 26.56, { isoCountryCode: 'TR', region: 'Edirne', city: 'Edirne' });
        expect(await detect()).toMatchObject({ cityName: 'Edirne', country: 'TR' });
    });

    it('stays at a place abroad while it is near, and moves on after a journey', async () => {
        mockListStored = true;
        const { checkTravelLocation } = prayers();
        const strasbourg = somewhere(48.584, 7.746, 'FR', 'Europe/Paris');
        stand(48.573, 7.815, { isoCountryCode: 'DE', region: 'Baden-Württemberg', city: 'Kehl' });
        expect(await checkTravelLocation(strasbourg)).toBeNull();
        jest.setSystemTime(new Date('2027-06-01T14:00:00Z'));
        stand(41.01, 28.98, { isoCountryCode: 'TR', region: 'İstanbul' });
        expect(await checkTravelLocation(strasbourg)).toMatchObject({ id: '9541' });
    });

    it('asks once a country before it leaves a place in Türkiye, and never again after a yes', async () => {
        mockListStored = true;
        const { checkTravelLocation, followAbroad, findPrayerLocation, markFollowAsked, mustAskToFollow } = prayers();
        const istanbul = findPrayerLocation();
        const hour = (n: number) => jest.setSystemTime(new Date(Date.parse('2027-06-01T12:00:00Z') + n * 3_600_000));
        const berlin = { isoCountryCode: 'DE', region: 'Berlin', city: 'Berlin' };
        stand(52.5, 13.4, berlin);
        const moved = (await checkTravelLocation(istanbul))!;
        expect(moved).toMatchObject({ cityName: 'Berlin' });
        expect(await mustAskToFollow(istanbul, moved)).toBe(true);
        await markFollowAsked('DE');
        // No: not in Berlin, nor anywhere else in Germany
        hour(2);
        expect(await checkTravelLocation(istanbul)).toBeNull();
        hour(4);
        stand(48.14, 11.58, { isoCountryCode: 'DE', region: 'Bayern', city: 'München' });
        expect(await checkTravelLocation(istanbul)).toBeNull();
        hour(6);
        stand(48.86, 2.35, { isoCountryCode: 'FR', region: 'Île-de-France', city: 'Paris' });
        const paris = (await checkTravelLocation(istanbul))!;
        expect(await mustAskToFollow(istanbul, paris)).toBe(true);
        await markFollowAsked('FR');
        await followAbroad();
        expect(await mustAskToFollow(istanbul, paris)).toBe(false);
        expect(await mustAskToFollow(paris, istanbul)).toBe(false);
        hour(8);
        stand(52.5, 13.4, berlin);
        expect(await checkTravelLocation(istanbul)).toMatchObject({ cityName: 'Berlin' });
    });
});
