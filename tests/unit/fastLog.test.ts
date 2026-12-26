import type { PrayerLocation } from '@/services/prayerTimes';

const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;
let mockSaveError: Error | null = null;
let mockViewAs = false;
let mockSupported = true;
let mockAnswers: { entry: string; date: string; fasted: boolean }[] = [];
let mockTimes: () => Promise<unknown[]> = async () => [];
const mockClear = jest.fn((_entries: string[]) => { });

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockReadError) throw mockReadError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockSaveError && key === 'threeMonths.v1') throw mockSaveError;
        mockStore.set(key, value);
    },
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => mockViewAs }));
jest.mock('@/services/prayerTimes', () => ({
    getMissedPrayers: () => [],
    makeUpMissedPrayer: () => { },
    getFastAnswers: () => mockAnswers,
    clearFastAnswers: (entries: string[]) => mockClear(entries),
    fetchPrayerTimes: () => mockTimes(),
    findPrayerDay: (times: unknown[]) => times[0],
    getNotificationSettings: async () => ({ fasting: { mode: true, ramadan: false } }),
    isPrayerNotificationSupported: () => mockSupported,
}));

const load = () => ({
    ...require('@/services/fastLog') as typeof import('@/services/fastLog'),
    ...require('@/services/threeMonths') as typeof import('@/services/threeMonths'),
    ...require('@/services/kazaTracker') as typeof import('@/services/kazaTracker'),
});
// 10 February 2027 is in Ramazan, 11 December 2026 is 1 Recep
const RAMADAN_DAY = new Date(2027, 1, 10);
const RECEP_DAY = new Date(2026, 11, 11);
const LOCATION = {} as PrayerLocation;
const answer = (date: string, fasted: boolean) => ({ entry: `${date}:${fasted ? 1 : 0}`, date, fasted });

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 1, 11, 12, 0));
    mockStore.clear();
    mockReadError = null;
    mockSaveError = null;
    mockViewAs = false;
    mockSupported = true;
    mockAnswers = [];
    mockTimes = async () => [{ aksam: '18:30' }];
});
afterEach(() => jest.useRealTimers());

describe('answering and marking', () => {
    it('a missed Ramazan day becomes an owed fast, and stops being one when corrected', async () => {
        const app = load();
        const listener = jest.fn();
        const unsubscribe = app.subscribeFastLog(listener);
        await app.recordFastAnswer(RAMADAN_DAY, false);
        expect((await app.loadThreeMonths()).fasts['2027-02-10']).toBe('missed');
        expect((await app.loadKaza()).oruc).toBe(1);
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        await app.recordFastAnswer(RAMADAN_DAY, true);
        expect((await app.loadKaza()).oruc).toBe(0);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('tapping a Ramazan day goes fasted, missed, unmarked with the owed count in step', async () => {
        const app = load();
        const seen: [string | undefined, number][] = [];
        for (let i = 0; i < 3; i++) {
            const state = await app.toggleFastDay(RAMADAN_DAY, true);
            seen.push([state.fasts['2027-02-10'], (await app.loadKaza()).oruc]);
        }
        expect(seen).toEqual([['fasted', 0], ['missed', 1], [undefined, 0]]);
    });

    it('stamps a change of plans or of the question switch, and only a change', async () => {
        const app = load();
        expect((await app.changeFastLog(state => state)).prefsAt).toBeUndefined();
        expect((await app.changeFastLog(state => ({ ...state, askFasts: true }))).prefsAt).toBe(Date.now());
        expect((await app.loadThreeMonths()).askFasts).toBe(true);
    });
});

describe('when the storage fails', () => {
    it('a fast that was not saved is not owed, and counts once when answered again', async () => {
        const app = load();
        mockSaveError = new Error('disk full');
        await expect(app.recordFastAnswer(RAMADAN_DAY, false)).rejects.toThrow('disk full');
        await app.toggleFastDay(RAMADAN_DAY, true).catch(() => { });
        expect((await app.loadKaza()).oruc).toBe(0);
        mockSaveError = null;
        await app.recordFastAnswer(RAMADAN_DAY, false);
        expect((await app.loadKaza()).oruc).toBe(1);
    });

    it('a failed read does not replace the log with the new day alone', async () => {
        const app = load();
        await app.toggleFastDay(RECEP_DAY, false);
        mockReadError = new Error('locked');
        await expect(app.recordFastAnswer(RAMADAN_DAY, true)).rejects.toThrow('locked');
        await expect(app.changeFastLog(state => ({ ...state, askFasts: true }))).rejects.toThrow('locked');
        mockReadError = null;
        expect((await app.loadThreeMonths()).fasts).toEqual({ '2026-12-11': 'fasted' });
    });
});

describe('the account copy', () => {
    it('brings its marks over and moves the owed fasts with them', async () => {
        const app = load();
        const listener = jest.fn();
        app.subscribeFastLog(listener);
        const remote = { fasts: { '2027-02-10': 'missed' as const }, plans: {} };
        await app.mergeRemoteFastLog(remote);
        expect((await app.loadThreeMonths()).fasts).toEqual(remote.fasts);
        expect((await app.loadKaza()).oruc).toBe(1);
        await app.mergeRemoteFastLog(remote);
        expect((await app.loadKaza()).oruc).toBe(1);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('changes no owed fasts when the log cannot be saved', async () => {
        const app = load();
        mockSaveError = new Error('disk full');
        await expect(app.mergeRemoteFastLog({ fasts: { '2027-02-10': 'missed' }, plans: {} })).rejects.toThrow('disk full');
        expect((await app.loadKaza()).oruc).toBe(0);
    });
});

describe('answers from the iftar notification', () => {
    it('are taken into the log and then forgotten', async () => {
        mockAnswers = [answer('2027-02-09', true), answer('2027-02-10', false), answer('broken', true)];
        const app = load();
        const listener = jest.fn();
        app.subscribeFastLog(listener);
        await app.importFastAnswers();
        expect((await app.loadThreeMonths()).fasts).toEqual({ '2027-02-09': 'fasted', '2027-02-10': 'missed' });
        expect((await app.loadKaza()).oruc).toBe(1);
        expect(mockClear).toHaveBeenCalledWith(mockAnswers.map(a => a.entry));
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('stay pending when the log cannot be saved', async () => {
        mockAnswers = [answer('2027-02-10', false)];
        mockSaveError = new Error('disk full');
        const app = load();
        await expect(app.importFastAnswers()).rejects.toThrow('disk full');
        expect(mockClear).not.toHaveBeenCalled();
        expect((await app.loadKaza()).oruc).toBe(0);
    });

    it('stay with the owner while another user is viewed', async () => {
        mockViewAs = true;
        mockAnswers = [answer('2027-02-10', true)];
        const app = load();
        await app.importFastAnswers();
        expect(mockClear).not.toHaveBeenCalled();
        expect((await app.loadThreeMonths()).fasts).toEqual({});
    });
});

describe('the fasting question', () => {
    it('takes its settings from the notifications, which only the apps have', async () => {
        expect(await load().loadFastQuestionPrefs()).toEqual({ fastingMode: true, ramadanAlerts: false });
        mockSupported = false;
        expect(await load().loadFastQuestionPrefs()).toEqual({ fastingMode: false, ramadanAlerts: false });
    });

    it('asks about today after iftar, and not once the notification answered it', async () => {
        const app = load();
        const evening = new Date(2026, 11, 11, 19, 0);
        expect(await app.pendingFastQuestion(LOCATION, evening)).toEqual(RECEP_DAY);
        mockAnswers = [answer('2026-12-11', true)];
        expect(await app.pendingFastQuestion(LOCATION, evening)).toBeNull();
    });

    it('asks only about yesterday when the prayer times cannot be loaded', async () => {
        mockTimes = async () => { throw new Error('offline'); };
        expect(await load().pendingFastQuestion(LOCATION, new Date(2026, 11, 12, 23, 0))).toEqual(RECEP_DAY);
    });
});
