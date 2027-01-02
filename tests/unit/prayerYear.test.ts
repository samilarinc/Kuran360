import type { PrayerTime } from '@/types';
import diyanetRows from './fixtures/diyanetRows.json';

const mockStore = new Map<string, string>();
const mockSetItem = jest.fn(async (key: string, value: string) => { mockStore.set(key, value); });
const mockNative = { setWidgetData: jest.fn(async (_json: string) => { }), stop: jest.fn(async () => { }), start: jest.fn(async (_json: string) => { }) };
const mockCalculated = jest.fn();

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: (key: string, value: string) => mockSetItem(key, value),
    getAllKeys: async () => [...mockStore.keys()],
    multiRemove: async (keys: string[]) => keys.forEach(key => mockStore.delete(key)),
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: mockNative }));
jest.mock('@/utils/prayerRows', () => {
    const real = jest.requireActual('@/utils/prayerRows');
    return { ...real, prayerRows: (...args: unknown[]) => { mockCalculated(); return real.prayerRows(...args); } };
});

const RECORD = 'prayerTimes.record';
const ANKARA = '9206';
const load = () => require('@/services/prayerTimes') as typeof import('@/services/prayerTimes');
const fetchFor = (id?: string) => {
    const { fetchPrayerTimes, findPrayerLocation } = load();
    return fetchPrayerTimes(findPrayerLocation(id));
};
/** The app closed and opened again */
const restart = () => jest.resetModules();
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const offline = jest.fn(async () => { throw new Error('offline'); });

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 2, 9, 0));
    mockStore.clear();
    globalThis.fetch = offline as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

describe('the rows', () => {
    it.each(Object.entries(diyanetRows as Record<string, PrayerTime[]>))('are the same as in Diyanet\'s tables (%s)', async (id, wanted) => {
        const { PRAYER_LOCATIONS, findPrayerDay } = load();
        const { prayerRows } = jest.requireActual('@/utils/prayerRows') as typeof import('@/utils/prayerRows');
        const place = PRAYER_LOCATIONS.find(l => l.id === id)!;
        const rows = prayerRows({ place, method: 'diyanet', asrFactor: null }, new Date(2025, 0, 1), new Date(2027, 11, 31))!;
        expect(rows).toHaveLength(3 * 365);
        for (const row of wanted) {
            const year = Number(row.miladi.match(/\d{4}/)![0]);
            expect(findPrayerDay(rows, new Date(year, 0, row.date_index))).toEqual(row);
        }
    });
});

describe('the record', () => {
    it('is calculated once, without a connection, and read from then on', async () => {
        const rows = await fetchFor();
        expect(await fetchFor()).toBe(rows);
        await settle();
        restart();
        expect(await fetchFor()).toEqual(rows);
        expect(mockCalculated).toHaveBeenCalledTimes(1);
        expect(mockSetItem).toHaveBeenCalledTimes(1);
        expect(offline).not.toHaveBeenCalled();
    });

    it('covers the night before the year and 13 months from its last day', async () => {
        const rows = await fetchFor();
        expect(rows[0].miladi).toBe('31 Aralık 2026 Perşembe');
        expect(rows.at(-1)!.miladi).toBe('31 Ocak 2029 Çarşamba');
        const { findPrayerDay, getPrayerStatus } = load();
        expect(findPrayerDay(rows, new Date(2028, 1, 29))?.miladi).toBe('29 Şubat 2028 Salı');
        expect(findPrayerDay(rows, new Date(2026, 11, 30))).toBeUndefined();
        expect(getPrayerStatus(rows, new Date(2027, 0, 1, 3, 0), 'Europe/Istanbul')?.currentAt).toEqual(new Date(2026, 11, 31, 19, 18));
    });

    it('is made again for another place', async () => {
        const istanbul = await fetchFor();
        await settle();
        const ankara = await fetchFor(ANKARA);
        expect(ankara[0].ogle).not.toBe(istanbul[0].ogle);
        await settle();
        restart();
        expect(await fetchFor(ANKARA)).toEqual(ankara);
        expect(mockCalculated).toHaveBeenCalledTimes(2);
        expect(JSON.parse(mockStore.get(RECORD)!).basis).toMatchObject({ method: 'diyanet', year: 2027, place: { country: 'TR', zone: 'Europe/Istanbul' } });
    });

    it('is renewed when a new year starts, also while the app stays open', async () => {
        await fetchFor();
        jest.setSystemTime(new Date(2028, 0, 1, 0, 1));
        expect((await fetchFor())[0].miladi).toBe('31 Aralık 2027 Cuma');
        expect(mockCalculated).toHaveBeenCalledTimes(2);
    });

    it('is made again when it is damaged, and the times still come when it can\'t be stored', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => { });
        mockStore.set(RECORD, '{"basis":');
        mockSetItem.mockRejectedValueOnce(new Error('full'));
        expect(await fetchFor()).toHaveLength(763);
        await settle();
        expect(warn).toHaveBeenCalledTimes(1);
        jest.restoreAllMocks();
    });

    it('takes the place of the tables older versions downloaded, and of nothing else', async () => {
        mockStore.set('prayerTimes.file.9541_istanbul.json', '[]');
        mockStore.set('prayerTimes.travelMode', '0');
        await fetchFor();
        await settle();
        expect([...mockStore.keys()].sort()).toEqual([RECORD, 'prayerTimes.travelMode']);
    });
});

it.each([
    [new Date(2026, 11, 31, 22, 0), '2026-12-30', '2028-01-30'],
    [new Date(2027, 0, 1, 0, 5), '2026-12-31', '2028-01-31'],
    [new Date(2027, 11, 31, 9, 0), '2027-12-30', '2029-01-29'],
])('native gets yesterday and the next 13 months (%s)', async (now, first, last) => {
    jest.setSystemTime(now);
    const { syncPrayerNotifications, findPrayerLocation } = load();
    await syncPrayerNotifications(findPrayerLocation(), ((key: string) => key) as any, 'tr');
    const { days } = JSON.parse(mockNative.setWidgetData.mock.calls.at(-1)![0]);
    const dates = days.map((day: { date: string }) => day.date);
    expect(dates[0]).toBe(first);
    expect(dates.at(-1)).toBe(last);
    expect(new Set(dates).size).toBe(397);
    const newYear = days.find((day: { date: string }) => day.date === '2027-01-01' || day.date === '2028-01-01');
    expect(newYear.info).toBe(newYear.date === '2027-01-01' ? '23 Recep 1448' : '4 Şaban 1449');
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
