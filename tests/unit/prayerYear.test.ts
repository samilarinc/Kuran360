import { PrayerTime } from '@/types';

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => { }) }));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
const mockNative = { setWidgetData: jest.fn(async (_json: string) => { }), stop: jest.fn(async () => { }), start: jest.fn(async () => { }) };
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: mockNative }));

const yearFile = (year: number): PrayerTime[] => Array.from({ length: 365 }, (_, i) => {
    const date = new Date(year, 0, i + 1);
    return {
        date_index: i + 1, miladi: `${date.getDate()} Ocak ${year}`, hicri: '1 Recep 1400',
        imsak: `06:${String(i % 60).padStart(2, '0')}`, gunes: '08:00', ogle: '13:00', ikindi: '15:00', aksam: '17:00', yatsi: '19:00',
    };
});

const load = () => require('@/services/prayerTimes') as typeof import('@/services/prayerTimes');

beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 31, 22, 0));
});
afterEach(() => jest.useRealTimers());

describe('the turn of the year', () => {
    it('approximates early January from the same dates, with a computed Hijri date', () => {
        const { findPrayerDay, getPrayerStatus } = load();
        const times = yearFile(2026);
        const day = findPrayerDay(times, new Date(2027, 0, 5))!;
        expect(day.imsak).toBe(times[4].imsak);
        expect(day.hicri).toBe('27 Recep 1448');
        expect(findPrayerDay(times, new Date(2027, 1, 8))).toBeUndefined();
        expect(getPrayerStatus(times, new Date(2027, 0, 1, 12, 0))?.today.ogle).toBe('13:00');
    });

    it('approximates late December from next year\'s data when it is published early', () => {
        const { findPrayerDay } = load();
        const times = yearFile(2027);
        expect(findPrayerDay(times, new Date(2026, 11, 31))?.imsak).toBe(times[364].imsak);
        expect(findPrayerDay(times, new Date(2026, 10, 30))).toBeUndefined();
    });

    it('fetches again once the cached year is over', async () => {
        jest.setSystemTime(new Date(2026, 9, 1));
        const fetchMock = jest.fn(async () => ({ ok: true, json: async () => yearFile(new Date().getFullYear()) }));
        global.fetch = fetchMock as unknown as typeof fetch;
        const { fetchPrayerTimes, findPrayerLocation, dataYear } = load();
        await fetchPrayerTimes(findPrayerLocation());
        await fetchPrayerTimes(findPrayerLocation());
        expect(fetchMock).toHaveBeenCalledTimes(1);
        jest.setSystemTime(new Date(2027, 0, 1, 9, 0));
        expect(dataYear(await fetchPrayerTimes(findPrayerLocation()))).toBe(2027);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it.each([[new Date(2026, 11, 31, 22, 0), '2026-12-30'], [new Date(2027, 0, 3, 9, 0), '2027-01-02']])(
        'sends native the days from yesterday into January (%s)', async (now, first) => {
            jest.setSystemTime(now);
            global.fetch = jest.fn(async () => ({ ok: true, json: async () => yearFile(2026) })) as unknown as typeof fetch;
            const { syncPrayerNotifications, findPrayerLocation } = load();
            await syncPrayerNotifications(findPrayerLocation(), ((key: string) => key) as any, 'tr');
            const { days } = JSON.parse(mockNative.setWidgetData.mock.calls.at(-1)![0]);
            expect(days[0].date).toBe(first);
            expect(days.at(-1).date).toBe('2027-01-31');
            expect(days.at(-1).info).toMatch(/^\d+ Şaban 1448$/);
        });
});

describe('the year folders', () => {
    /** The server: each folder's year, everything else missing */
    const serve = (folders: Record<string, number>) => {
        global.fetch = jest.fn(async (url: string) => {
            const year = folders[url.split('/').at(-2)!];
            return { ok: !!year, status: 404, json: async () => yearFile(year).map(row => ({ ...row, ogle: `13:${year % 100}` })) };
        }) as unknown as typeof fetch;
    };
    const noon = async (date: Date) => {
        const { fetchPrayerTimes, findPrayerDay, findPrayerLocation } = load();
        return findPrayerDay(await fetchPrayerTimes(findPrayerLocation()), date)?.ogle;
    };

    it('brings next year\'s real times along in December', async () => {
        serve({ '2025_ezan': 2026, '2027_ezan': 2027 });
        expect(await noon(new Date(2026, 11, 31))).toBe('13:26');
        expect(await noon(new Date(2027, 0, 1))).toBe('13:27');
        expect(await noon(new Date(2027, 5, 1))).toBe('13:27');
    });

    it('reads the stored next year when the new year starts offline', async () => {
        serve({ '2025_ezan': 2026, '2027_ezan': 2027 });
        const storage = require('@react-native-async-storage/async-storage');
        await noon(new Date());
        const stored = storage.setItem.mock.calls.at(-1)[1];
        jest.resetModules();
        jest.setSystemTime(new Date(2027, 0, 1, 9, 0));
        global.fetch = jest.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
        require('@react-native-async-storage/async-storage').getItem.mockImplementation(async () => stored);
        const { fetchPrayerTimes, findPrayerLocation, dataYear } = load();
        const times = await fetchPrayerTimes(findPrayerLocation());
        expect(dataYear(times)).toBe(2027);
        expect(times).toHaveLength(365);
    });

    it('falls back to the running year\'s folder', async () => {
        jest.setSystemTime(new Date(2027, 0, 1, 9, 0));
        serve({ '2025_ezan': 2027 });
        expect(await noon(new Date())).toBe('13:27');
    });
});

describe('next year\'s data published early', () => {
    it('still sends native the last days of December', async () => {
        jest.setSystemTime(new Date(2026, 11, 30, 9, 0));
        global.fetch = jest.fn(async () => ({ ok: true, json: async () => yearFile(2027) })) as unknown as typeof fetch;
        const { syncPrayerNotifications, findPrayerLocation } = load();
        await syncPrayerNotifications(findPrayerLocation(), ((key: string) => key) as any, 'tr');
        const { days } = JSON.parse(mockNative.setWidgetData.mock.calls.at(-1)![0]);
        expect(days.slice(0, 4).map((day: { date: string }) => day.date)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    });
});

describe('locations', () => {
    it('has a center for every province', () => {
        const { PRAYER_LOCATIONS, matchPrayerLocation } = load();
        const provinces = new Set(PRAYER_LOCATIONS.map(l => l.cityName));
        expect(provinces.size).toBe(81);
        expect(PRAYER_LOCATIONS.filter(l => !l.districtName)).toHaveLength(81);
        expect(matchPrayerLocation({ provinces: ['Yozgat'], districts: ['Merkez'] })?.id).toBe('9949');
        expect(matchPrayerLocation({ provinces: ['Zonguldak'], districts: ['Merkez'] })?.id).toBe('9955');
    });
});
