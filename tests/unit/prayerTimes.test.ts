import type { PrayerTime } from '@/types';
import type { PrayerNotificationSettings } from '@/services/prayerTimes';

let mockOS = 'android';
let mockVersion = 34;
let mockViewAs = false;
let mockVc56 = true;
let mockHasNative = true;
let mockPosted = 'granted';
const mockStore = new Map<string, string>();
const mockRequest = jest.fn(async (_permission: string) => mockPosted);
const mockLocation = {
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: jest.fn(),
    requestForegroundPermissionsAsync: jest.fn(),
    getLastKnownPositionAsync: jest.fn(),
    getCurrentPositionAsync: jest.fn(),
    reverseGeocodeAsync: jest.fn(),
};
const mockPick = jest.fn();
const mockNative = {
    start: jest.fn(async (_json: string) => { }),
    stop: jest.fn(async () => { }),
    setWidgetData: jest.fn(async (_json: string) => { }),
    importSound: jest.fn(async (_uri: string, extension: string) => `sound.${extension}`),
    deleteSound: jest.fn(),
    getMissedPrayers: jest.fn(() => ['2026-12-25:3']),
    makeUpPrayer: jest.fn(),
    canScheduleExactAlarms: jest.fn(() => false),
    openExactAlarmSettings: jest.fn(),
} as Record<string, jest.Mock>;

jest.mock('react-native', () => ({
    Platform: { get OS() { return mockOS; }, get Version() { return mockVersion; } },
    PermissionsAndroid: {
        PERMISSIONS: { POST_NOTIFICATIONS: 'post' },
        RESULTS: { GRANTED: 'granted' },
        request: (permission: string) => mockRequest(permission),
        check: async () => mockPosted === 'granted',
    },
}));
jest.mock('expo-location', () => mockLocation);
jest.mock('expo-document-picker', () => ({ getDocumentAsync: () => mockPick() }));
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///app/Documents/' }));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => mockViewAs }));
jest.mock('@/constants/nativeFeatures', () => ({ get HAS_VC56_NATIVE() { return mockVc56; } }));
jest.mock('../../modules/prayer-notification', () => ({ get PrayerNotification() { return mockHasNative ? mockNative : null; } }));

const g = globalThis as any;
const realFetch = g.fetch;
const LAST_CHECK = 'prayerTimes.travelLastCheck.v2';
const SETTINGS = 'prayerTimes.notificationSettings';
const ISTANBUL = { latitude: 41.01, longitude: 28.98 };
const ANKARA = { latitude: 39.92, longitude: 32.85 };
// A Friday
const NOW = new Date(2026, 11, 25, 12, 0);

const load = () => require('@/services/prayerTimes') as typeof import('@/services/prayerTimes');
const yearFile = (year: number): PrayerTime[] => Array.from({ length: 365 }, (_, i) => {
    const date = new Date(year, 0, i + 1);
    return {
        date_index: i + 1, miladi: `${date.getDate()} Ocak ${year}`, hicri: '1 Recep 1448',
        imsak: '06:00', gunes: '08:00', ogle: '13:00', ikindi: '15:00', aksam: '17:00', yatsi: '19:00',
    };
});
const json = (body: unknown, status = 200) => ({ ok: status === 200, status, json: async () => body });
const fix = (coords: typeof ISTANBUL) => ({ coords });
/** The device is at `coords`, which its geocoder names */
const standAt = (coords: typeof ISTANBUL, region: string, isoCountryCode = 'TR') => {
    mockLocation.getCurrentPositionAsync.mockResolvedValue(fix(coords));
    mockLocation.reverseGeocodeAsync.mockResolvedValue([{ isoCountryCode, region, subregion: null, city: null }]);
};
/** Saves the settings, syncs and returns the config the native side got */
const sync = async (settings: object) => {
    mockStore.set(SETTINGS, JSON.stringify(settings));
    g.fetch = jest.fn(async () => json(yearFile(2026)));
    const { syncPrayerNotifications, findPrayerLocation } = load();
    await syncPrayerNotifications(findPrayerLocation(), ((key: string) => key) as any, 'tr');
    const call = mockNative.start.mock.calls.at(-1);
    return call ? JSON.parse(call[0]) : null;
};
const quiet = {
    cuma: { enabled: false }, fasting: { ramadan: false }, specialDays: { enabled: false },
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    jest.spyOn(console, 'warn').mockImplementation(() => { });
    mockOS = 'android';
    mockVersion = 34;
    mockViewAs = false;
    mockVc56 = true;
    mockHasNative = true;
    mockPosted = 'granted';
    mockStore.clear();
    mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    mockLocation.getLastKnownPositionAsync.mockResolvedValue(null);
    standAt(ISTANBUL, 'İstanbul');
});
afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    g.fetch = realFetch;
});

describe('fetching the times', () => {
    it.each([['web', ''], ['android', 'https://kuran360.com']])('asks the right server on %s', async (os, base) => {
        mockOS = os;
        g.fetch = jest.fn(async () => json(yearFile(2026)));
        const { fetchPrayerTimes, findPrayerLocation } = load();
        const location = findPrayerLocation('unknown-id');
        expect(location.id).toBe('9541');
        await fetchPrayerTimes(location);
        expect(g.fetch.mock.calls[0][0]).toBe(`${base}/2025_ezan/${location.fileName}`);
    });

    it('fails offline when nothing was downloaded before', async () => {
        g.fetch = jest.fn(async () => json(null, 500));
        const { fetchPrayerTimes, findPrayerLocation } = load();
        await expect(fetchPrayerTimes(findPrayerLocation())).rejects.toThrow('HTTP 500');
    });

    it('drops the finished year from the stored copy, but keeps an old copy when it is all there is', async () => {
        g.fetch = jest.fn(async () => { throw new Error('offline'); });
        const { fetchPrayerTimes, findPrayerLocation, dataYear } = load();
        const location = findPrayerLocation();
        const other = findPrayerLocation('9949');
        mockStore.set(`prayerTimes.file.${location.fileName}`, JSON.stringify([...yearFile(2025), ...yearFile(2026)]));
        mockStore.set(`prayerTimes.file.${other.fileName}`, JSON.stringify(yearFile(2025)));
        expect(dataYear(await fetchPrayerTimes(location))).toBe(2026);
        expect(await fetchPrayerTimes(other)).toHaveLength(365);
    });
});

describe('the prayer now and next', () => {
    const status = (hours: number, minutes: number) => load().getPrayerStatus(yearFile(2026), new Date(2026, 5, 15, hours, minutes));

    it('is between two of today\'s times', () => {
        expect(status(14, 0)).toMatchObject({ currentIndex: 2, nextIndex: 3, nextAt: new Date(2026, 5, 15, 15) });
    });

    it('is last night\'s yatsı before imsak', () => {
        expect(status(5, 0)).toMatchObject({ currentIndex: 5, nextIndex: 0, currentAt: new Date(2026, 5, 14, 19), nextAt: new Date(2026, 5, 15, 6) });
    });

    it('counts to tomorrow\'s imsak after yatsı', () => {
        expect(status(23, 0)).toMatchObject({ currentIndex: 5, nextIndex: 0, currentAt: new Date(2026, 5, 15, 19), nextAt: new Date(2026, 5, 16, 6) });
    });

    it('is unknown without the day\'s data', () => {
        expect(load().getPrayerStatus(yearFile(2026), new Date(2028, 5, 15))).toBeNull();
    });
});

it('writes countdowns, dates, places and the alarm time', () => {
    const { formatCountdown, formatPrayerDate, formatLocationName, morningAlarmTime } = load();
    expect(formatCountdown(8_107_900)).toBe('02:15:07');
    expect(formatCountdown(-5)).toBe('00:00:00');
    expect(formatPrayerDate(NOW, 'en-US')).toBe('Friday, December 25, 2026');
    expect(formatLocationName({ cityName: 'Ankara', districtName: null })).toBe('Ankara');
    expect(formatLocationName({ cityName: 'Ankara', districtName: 'Polatli' })).toBe('Ankara, Polatli');
    const day = { imsak: '05:50', gunes: '07:10' };
    const alarm = { enabled: true, sound: 'alarm', vibrate: true, snooze: 10 };
    expect(morningAlarmTime({ ...alarm, anchor: 'imsak', offset: 15 }, day)).toBe('06:05');
    expect(morningAlarmTime({ ...alarm, anchor: 'gunes', offset: 30 }, day)).toBe('06:40');
    expect(morningAlarmTime({ ...alarm, anchor: 'gunes', offset: 30 }, { ...day, gunes: '00:10' })).toBe('23:40');
});

describe('matching an address', () => {
    const match = (provinces: string[], districts: string[], countryCode?: string) =>
        load().matchPrayerLocation({ countryCode, provinces, districts });

    it('takes the district of the province, else the province centre', () => {
        expect(match(['Zonguldak'], ['Karadeniz Ereğli'], 'tr')).toMatchObject({ cityName: 'Zonguldak', districtName: expect.stringMatching(/eregli/i) });
        expect(match(['İstanbul'], ['Bilinmeyen'])).toMatchObject({ cityName: 'Istanbul', districtName: null });
    });

    it('accepts a district alone only when one province has it', () => {
        expect(match(['?'], ['Polatli'])).toMatchObject({ cityName: 'Ankara' });
        expect(match(['?'], ['Edremit'])).toBeNull();
        expect(match(['?'], ['Bilinmeyen'])).toBeNull();
    });

    it('finds nothing abroad', () => {
        expect(match(['Ankara'], [], 'DE')).toBeNull();
    });
});

describe('finding the location', () => {
    it('asks for permission, unless silent', async () => {
        mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false });
        const { detectPrayerLocation } = load();
        expect(await detectPrayerLocation()).toEqual({ status: 'denied' });
        expect((await detectPrayerLocation(true)).status).toBe('found');
        expect(mockLocation.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
    });

    it('uses a recent fix without waiting for a new one, and remembers where it looked', async () => {
        mockLocation.getLastKnownPositionAsync.mockResolvedValue(fix(ANKARA));
        mockLocation.reverseGeocodeAsync.mockResolvedValue([{ isoCountryCode: 'TR', region: 'Ankara' }]);
        const result = await load().detectPrayerLocation();
        expect(result).toMatchObject({ status: 'found', coords: ANKARA, location: { cityName: 'Ankara' } });
        expect(mockLocation.getCurrentPositionAsync).not.toHaveBeenCalled();
        expect(JSON.parse(mockStore.get(LAST_CHECK)!)).toMatchObject({ ...ANKARA, at: NOW.getTime() });
    });

    it('reads a fresh position when the cached one cannot be read', async () => {
        mockLocation.getLastKnownPositionAsync.mockRejectedValue(new Error('no provider'));
        expect(await load().detectPrayerLocation()).toMatchObject({ status: 'found', coords: ISTANBUL });
    });

    it.each([
        ['fails', 'android', () => mockLocation.reverseGeocodeAsync.mockRejectedValue(new Error('unavailable')), true],
        ['knows nothing', 'web', () => mockLocation.reverseGeocodeAsync.mockResolvedValue([]), false],
    ])('asks OpenStreetMap when the device geocoder %s', async (_name, os, geocoder, identifies) => {
        mockOS = os;
        geocoder();
        g.fetch = jest.fn(async () => json({ address: { country_code: 'tr', province: 'Ankara', town: 'Polatlı' } }));
        expect(await load().detectPrayerLocation()).toMatchObject({ status: 'found', location: { districtName: 'Polatli' } });
        expect('User-Agent' in g.fetch.mock.calls[0][1].headers).toBe(identifies);
    });

    it.each([
        ['abroad', () => standAt(ISTANBUL, 'Bayern', 'DE')],
        ['at sea', () => { mockLocation.reverseGeocodeAsync.mockResolvedValue([]); g.fetch = jest.fn(async () => json({ error: 'x' })); }],
    ])('finds nothing %s', async (_name, arrange) => {
        arrange();
        expect(await load().detectPrayerLocation()).toEqual({ status: 'notFound' });
        expect(mockStore.has(LAST_CHECK)).toBe(false);
    });
});

describe('travel mode', () => {
    const lastCheck = (hoursAgo: number, id = '9541') =>
        mockStore.set(LAST_CHECK, JSON.stringify({ ...ISTANBUL, at: NOW.getTime() - hoursAgo * 3600_000, id }));
    const stored = () => JSON.parse(mockStore.get(LAST_CHECK)!);

    it('is on until turned off', async () => {
        const times = load();
        expect(await times.isTravelModeOn()).toBe(true);
        await times.setTravelMode(false);
        expect(await times.isTravelModeOn()).toBe(false);
        standAt(ANKARA, 'Ankara');
        expect(await times.checkTravelLocation('9541')).toBeNull();
        await times.setTravelMode(true);
        expect(await times.checkTravelLocation('9541')).toMatchObject({ cityName: 'Ankara' });
    });

    it('never asks for permission', async () => {
        mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
        expect(await load().checkTravelLocation('9541')).toBeNull();
        expect(mockLocation.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    });

    it('looks at most once an hour', async () => {
        lastCheck(0.5);
        standAt(ANKARA, 'Ankara');
        expect(await load().checkTravelLocation('9541')).toBeNull();
        expect(mockLocation.getCurrentPositionAsync).not.toHaveBeenCalled();
    });

    it('does not look the place up again near the last one', async () => {
        lastCheck(2);
        standAt({ latitude: 41.03, longitude: 28.98 }, 'Ankara');
        expect(await load().checkTravelLocation('9541')).toBeNull();
        expect(mockLocation.reverseGeocodeAsync).not.toHaveBeenCalled();
        expect(stored().at).toBe(NOW.getTime());
    });

    it('looks it up nearby too when another location was picked since', async () => {
        lastCheck(2);
        expect(await load().checkTravelLocation('9949')).toMatchObject({ cityName: 'Istanbul' });
    });

    it('switches after a journey and stays quiet in the same place', async () => {
        lastCheck(2);
        standAt(ANKARA, 'Ankara');
        const moved = await load().checkTravelLocation('9541');
        expect(moved).toMatchObject({ cityName: 'Ankara' });
        lastCheck(2, moved!.id);
        expect(await load().checkTravelLocation(moved!.id)).toBeNull();
    });

    it('keeps the location abroad and waits an hour', async () => {
        lastCheck(2);
        standAt(ANKARA, 'Bayern', 'DE');
        expect(await load().checkTravelLocation('9541')).toBeNull();
        expect(stored()).toEqual({ ...ANKARA, at: NOW.getTime(), id: '9541' });
    });
});

describe('notification settings', () => {
    const read = async (saved?: object) => {
        if (saved) mockStore.set(SETTINGS, JSON.stringify(saved));
        return load().getNotificationSettings();
    };

    it('start with no prayer alerts', async () => {
        const settings = await read();
        expect(settings.alerts).toHaveLength(6);
        expect(settings.alerts.some(a => a.atTime || a.before)).toBe(false);
        expect(settings.ongoing).toBe(false);
    });

    it('fill in what an older version did not save', async () => {
        const settings = await read({ alerts: [{ atTime: true }], cuma: { before: 30 }, collapsedTimes: true });
        expect(settings.alerts[0]).toEqual({ atTime: true, before: 0, sound: 'default' });
        expect(settings.alerts[5]).toEqual({ atTime: false, before: 0, sound: 'default' });
        expect(settings.cuma).toEqual({ enabled: true, before: 30, silence: false, silenceMinutes: 60 });
        expect(settings.ongoingStyle).toBe('simpleTimes');
        expect('collapsedTimes' in settings).toBe(false);
    });

    it('keep a chosen style and one switch for all special days', async () => {
        const settings = await read({ ongoingStyle: 'gold', collapsedTimes: true, specialDays: { enabled: true, categories: { blessed: false } } });
        expect(settings.ongoingStyle).toBe('gold');
        expect(settings.specialDays.categories).toEqual({ kandil: true, bayram: true, blessed: true });
    });

    it('know whether anything is on, and what was just turned on', async () => {
        const times = load();
        const off = await read(quiet);
        const on = (change: Partial<PrayerNotificationSettings>) => ({ ...off, ...change });
        expect(times.hasAnyNotification(off)).toBe(false);
        expect(times.hasAnyNotification(on({ ongoing: true }))).toBe(true);
        expect(times.turnsOnNotification(off, on({ ongoing: true }))).toBe(true);
        expect(times.turnsOnNotification(on({ ongoing: true }), off)).toBe(false);
        const silence = on({ cuma: { ...off.cuma, silence: true } });
        expect(times.hasAnyNotification(silence)).toBe(true);
        // Silencing posts no notification, so it needs no permission
        expect(times.turnsOnNotification(off, silence)).toBe(false);
        mockOS = 'ios';
        expect(times.hasAnyNotification(silence)).toBe(false);
    });
});

describe('offering Cuma silence', () => {
    it('offers once, on a Friday, and can turn it on', async () => {
        const times = load();
        expect(await times.shouldOfferCumaSilence()).toBe(true);
        await times.markCumaSilenceOffered();
        expect(await times.shouldOfferCumaSilence()).toBe(false);
        await times.enableCumaSilence();
        expect((await times.getNotificationSettings()).cuma).toMatchObject({ silence: true, enabled: true });
    });

    it.each([
        ['on another day', () => jest.setSystemTime(new Date(2026, 11, 26, 12, 0))],
        ['on iOS', () => { mockOS = 'ios'; }],
        ['on an older build', () => { mockVc56 = false; }],
        ['while viewing another user', () => { mockViewAs = true; }],
        ['when it is on already', () => { mockStore.set(SETTINGS, JSON.stringify({ cuma: { silence: true } })); }],
    ])('does not offer it %s', async (_name, arrange) => {
        arrange();
        expect(await load().shouldOfferCumaSilence()).toBe(false);
    });
});

describe('sending the settings to the phone', () => {
    it('stops the notifications but still feeds the widgets when nothing is on', async () => {
        expect(await sync(quiet)).toBeNull();
        expect(mockNative.stop).toHaveBeenCalledTimes(1);
        const widgets = JSON.parse(mockNative.setWidgetData.mock.calls[0][0]);
        expect(widgets.days[0]).toMatchObject({ date: '2026-12-24', times: ['06:00', '08:00', '13:00', '15:00', '17:00', '19:00'] });
    });

    it('replaces sounds that were removed from the library', async () => {
        const config = await sync({
            sounds: [{ name: 'mine.mp3', label: 'x' }],
            alerts: [{ atTime: true, sound: 'mine.mp3' }, { sound: 'gone.mp3' }, { sound: 'vibrate' }],
            morningAlarm: { enabled: true, sound: 'gone.mp3' },
        });
        expect(config.alerts.slice(0, 3).map((a: { sound: string }) => a.sound)).toEqual(['mine.mp3', 'default', 'vibrate']);
        expect(config.morningAlarm).toMatchObject({ enabled: true, sound: 'alarm' });
        const kept = await sync({ sounds: [{ name: 'mine.mp3', label: 'x' }], morningAlarm: { sound: 'mine.mp3' } });
        expect(kept.morningAlarm.sound).toBe('mine.mp3');
    });

    it.each([['android', 45], ['ios', 0]])('silences for Cuma only on Android (%s)', async (os, minutes) => {
        mockOS = os;
        const config = await sync({ cuma: { silence: true, silenceMinutes: 45 }, fasting: { sahurBefore: 30 } });
        expect(config.cuma).toEqual({ enabled: true, before: 60, silence: minutes });
        expect(config.fasting).toEqual({ ramadan: true, mode: false, sahurBefore: 30, iftar: true });
    });

    it('marks every day as a fasting day in fasting mode', async () => {
        const config = await sync({ fasting: { mode: true } });
        expect(config.days[0]).toMatchObject({ ramadan: false, fasting: true });
    });

    it('sends the coming special days in order, with their texts', async () => {
        const { reminders } = await sync({});
        expect(reminders.length).toBeGreaterThan(0);
        const at = reminders.map((r: { at: number }) => r.at);
        expect(at).toEqual([...at].sort((a, b) => a - b));
        expect(at[0]).toBeGreaterThan(NOW.getTime());
        const texts = reminders.map((r: { text: string }) => r.text);
        expect(texts).toEqual(expect.arrayContaining([
            expect.stringMatching(/^specialDays\.texts\./), 'specialDays.early.night', 'specialDays.early.day',
        ]));
        expect((await sync({ specialDays: { leadDays: 3 } })).reminders.length).toBe(reminders.length);
        expect((await sync({ specialDays: { enabled: false } })).reminders).toEqual([]);
    });

    it('does nothing while viewing another user, or without the native module', async () => {
        mockViewAs = true;
        await sync({ ongoing: true });
        mockViewAs = false;
        mockHasNative = false;
        jest.resetModules();
        await sync({ ongoing: true });
        expect(mockNative.setWidgetData).not.toHaveBeenCalled();
        expect(mockNative.start).not.toHaveBeenCalled();
    });
});

describe('permissions', () => {
    it.each([
        ['android', 34, 'granted', true],
        ['android', 34, 'denied', false],
        ['android', 32, 'denied', true],
        ['web', 0, 'denied', true],
    ])('on %s %i with the answer %s', async (os, version, answer, allowed) => {
        mockOS = os;
        mockVersion = version;
        mockPosted = answer;
        const times = load();
        expect(await times.requestNotificationPermission()).toBe(allowed);
        expect(await times.hasNotificationPermission()).toBe(allowed);
    });

    it('on iOS asks the native module, and counts an old one as not allowed', async () => {
        mockOS = 'ios';
        const times = load();
        expect(await times.requestNotificationPermission()).toBe(false);
        expect(await times.hasNotificationPermission()).toBe(false);
        mockNative.requestPermission = jest.fn(async () => true);
        mockNative.hasPermission = jest.fn(async () => true);
        expect(await times.requestNotificationPermission()).toBe(true);
        expect(await times.hasNotificationPermission()).toBe(true);
        delete mockNative.requestPermission;
        delete mockNative.hasPermission;
    });
});

describe('the sound library', () => {
    it.each([['call.ogg', 'ogg'], ['noextension', 'mp3']])('imports %s', async (file, extension) => {
        mockPick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///pick', name: file }] });
        expect(await load().importAlertSound()).toEqual({ name: `sound.${extension}`, label: file });
    });

    it('adds nothing when picking is cancelled or there is no native module', async () => {
        mockPick.mockResolvedValue({ canceled: true });
        expect(await load().importAlertSound()).toBeNull();
        mockHasNative = false;
        expect(await load().importAlertSound()).toBeNull();
        expect(mockNative.importSound).not.toHaveBeenCalled();
    });

    it.each([['ios', 'file:///app/Library/Sounds/a.caf'], ['android', 'file:///app/Documents/prayer_sounds/a.caf']])(
        'plays a sound from where %s keeps it', (os, uri) => {
            mockOS = os;
            expect(load().alertSoundUri('a.caf')).toBe(uri);
        });
});

describe('what the notifications recorded', () => {
    it('gives the kaza list and fasting answers', () => {
        const times = load();
        expect(times.getMissedPrayers()).toEqual([{ date: '2026-12-25', index: 3 }]);
        expect(times.getFastAnswers()).toEqual([]);
        mockNative.getFastAnswers = jest.fn(() => ['2026-12-24:1', '2026-12-25:0']);
        expect(times.getFastAnswers()).toEqual([
            { entry: '2026-12-24:1', date: '2026-12-24', fasted: true },
            { entry: '2026-12-25:0', date: '2026-12-25', fasted: false },
        ]);
        delete mockNative.getFastAnswers;
    });

    it('is empty without the native module, where alarms need no setting', () => {
        mockHasNative = false;
        const times = load();
        expect(times.getMissedPrayers()).toEqual([]);
        expect(times.isPrayerNotificationSupported()).toBe(false);
        expect(times.isOngoingNotificationSupported()).toBe(false);
        expect(times.canScheduleExactAlarms()).toBe(true);
        expect(times.canUseFullScreenIntent()).toBe(true);
    });
});
