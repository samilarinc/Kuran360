import type { AppSettings } from '@/types';

/** The hooks with just enough of React: state and memo in one cell each, effects run at once */

let mockState: unknown;
let mockMemo: { value: unknown; deps: unknown[] } | undefined;
let mockSettings: Partial<AppSettings> = {};

jest.mock('react', () => ({
    useState: (first: () => unknown) => {
        mockState ??= first();
        return [mockState, (next: (previous: unknown) => unknown) => { mockState = next(mockState); }];
    },
    useEffect: (effect: () => void) => { effect(); },
    useMemo: (make: () => unknown, deps: unknown[]) => {
        if (!mockMemo || deps.some((dep, i) => dep !== mockMemo!.deps[i])) mockMemo = { value: make(), deps };
        return mockMemo.value;
    },
}));
jest.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => { } }) }, Platform: { OS: 'android' }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'tr' } }));
jest.mock('@/contexts/SettingsContext', () => ({ useSettings: () => ({ settings: mockSettings }) }));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: null }));

import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { useToday } from '@/hooks/useToday';

afterEach(() => jest.useRealTimers());

it('keeps the place while only the object of the setting is new', () => {
    const world = { name: 'Berlin', region: null, country: 'DE', lat: 52.52, lng: 13.41, height: 74, zone: 'Europe/Berlin', instead: '9541' };
    const setting = { id: '9541', cityName: 'Istanbul', districtName: null, world };
    mockSettings = { prayerLocation: setting, prayerMethod: 'diyanet', asrFactor: null };
    const first = usePrayerLocation();
    expect(first).toMatchObject({ cityName: 'Berlin', zone: 'Europe/Berlin' });
    // The account gives the fields in an order of its own
    mockSettings = { ...mockSettings, prayerLocation: { world: Object.fromEntries(Object.entries(world).reverse()) as typeof world, districtName: null, cityName: 'Istanbul', id: '9541' } };
    expect(usePrayerLocation()).toBe(first);
    mockSettings = { ...mockSettings, prayerMethod: 'mwl' };
    expect(usePrayerLocation()).toMatchObject({ cityName: 'Berlin', method: 'mwl' });
});

it.each([
    // The clock goes from 24:00 on the 4th to 01:00 on the 5th
    ['America/Santiago', '2027-09-05T02:30:00Z', '2027-09-05T04:00:00Z', 5],
    ['Europe/Istanbul', '2027-09-04T20:30:00Z', '2027-09-04T21:00:00Z', 5],
])('turns the day in %s without a storm of timers', (zone, evening, midnight, day) => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(evening));
    mockState = undefined;
    const timers = jest.spyOn(global, 'setTimeout');
    useToday(zone);
    jest.advanceTimersByTime(Date.parse(midnight) - Date.parse(evening) - 1000);
    expect((mockState as Date).getDate()).toBe(day - 1);
    jest.advanceTimersByTime(62_000);
    expect((mockState as Date).getDate()).toBe(day);
    expect(timers.mock.calls.length).toBeLessThan(65);
    timers.mockRestore();
});
