const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;
let mockSaveError: Error | null = null;
let mockViewAs = false;
/** The notification's kaza list */
let mockMissed: { date: string; index: number }[] = [];
const mockMakeUp = jest.fn((date: string, index: number) => {
    mockMissed = mockMissed.filter(entry => entry.date !== date || entry.index !== index);
});

export { };

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockReadError) throw mockReadError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockSaveError) throw mockSaveError;
        mockStore.set(key, value);
    },
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => mockViewAs }));
jest.mock('@/services/prayerTimes', () => ({
    getMissedPrayers: () => mockMissed,
    makeUpMissedPrayer: (date: string, index: number) => mockMakeUp(date, index),
}));

const KEY = 'kaza.tracker.v1';
const load = () => require('@/services/kazaTracker') as typeof import('@/services/kazaTracker');
const zero = { sabah: 0, ogle: 0, ikindi: 0, aksam: 0, yatsi: 0, vitir: 0, oruc: 0 };

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockStore.clear();
    mockReadError = null;
    mockSaveError = null;
    mockViewAs = false;
    mockMissed = [];
});
afterEach(() => jest.restoreAllMocks());

describe('the counts', () => {
    it('start at zero, also when what is stored cannot be read', async () => {
        expect(await load().loadKaza()).toEqual(zero);
        mockStore.set(KEY, '{broken');
        expect(await load().loadKaza()).toEqual(zero);
    });

    it('are not saved over when they cannot be read', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        const kaza = load();
        await kaza.updateKaza(counts => ({ ...counts, sabah: 40 }));
        mockMissed = [{ date: '2026-12-01', index: 0 }];
        mockReadError = new Error('locked');
        expect(await kaza.loadKaza()).toEqual(zero);
        await expect(kaza.updateKaza(counts => ({ ...counts, ogle: 1 }))).rejects.toThrow('locked');
        await expect(kaza.loadKazaTally()).rejects.toThrow('locked');
        mockReadError = null;
        expect((await kaza.loadKaza()).sabah).toBe(41);
    });

    it('keeps the counts saved by a version from before the account sync', async () => {
        mockStore.set(KEY, JSON.stringify({ counts: { sabah: 4, oruc: 2 } }));
        const kaza = load();
        expect(await kaza.loadKaza()).toEqual({ ...zero, sabah: 4, oruc: 2 });
        expect((await kaza.loadKazaTally()).owed.sabah).toBe(4);
    });

    it('saves a change, tells the open screens and records it as owed or made up', async () => {
        const kaza = load();
        const listener = jest.fn();
        const unsubscribe = kaza.subscribeKaza(listener);
        await kaza.updateKaza(counts => ({ ...counts, ogle: 5 }));
        expect(await kaza.updateKaza(counts => ({ ...counts, ogle: 3 }))).toEqual({ ...zero, ogle: 3 });
        expect(listener).toHaveBeenLastCalledWith({ ...zero, ogle: 3 });
        const tally = await kaza.loadKazaTally();
        expect([tally.owed.ogle, tally.madeUp.ogle]).toEqual([5, 2]);
        unsubscribe();
        await kaza.updateKaza(counts => ({ ...counts, ogle: 9 }));
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('does not lose a change made while another is being saved', async () => {
        const kaza = load();
        const add = () => kaza.updateKaza(counts => ({ ...counts, vitir: counts.vitir + 1 }));
        await Promise.all([add(), add(), add()]);
        expect((await kaza.loadKaza()).vitir).toBe(3);
    });
});

describe('prayers answered "Kılmadım" on a notification', () => {
    it('are counted once each', async () => {
        // 1 is güneş, which has no kaza
        mockMissed = [{ date: '2026-12-01', index: 0 }, { date: '2026-12-01', index: 1 }, { date: '2026-12-01', index: 5 }];
        expect(await load().loadKaza()).toEqual({ ...zero, sabah: 1, yatsi: 1 });
        jest.resetModules();
        expect(await load().loadKaza()).toEqual({ ...zero, sabah: 1, yatsi: 1 });
    });

    it('leave the counts when made up from the notification', async () => {
        mockMissed = [{ date: '2026-12-01', index: 2 }, { date: '2026-12-02', index: 2 }];
        const kaza = load();
        expect((await kaza.loadKaza()).ogle).toBe(2);
        mockMissed = [{ date: '2026-12-02', index: 2 }];
        expect((await kaza.loadKaza()).ogle).toBe(1);
    });

    it('do not push a count below zero when it was already lowered by hand', async () => {
        mockMissed = [{ date: '2026-12-01', index: 3 }];
        const kaza = load();
        await kaza.updateKaza(counts => ({ ...counts, ikindi: 0 }));
        mockMissed = [];
        expect((await kaza.loadKaza()).ikindi).toBe(0);
        expect((await kaza.loadKazaTally()).madeUp.ikindi).toBe(1);
    });

    it('are still shown when saving fails, and saved on a later read', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        mockMissed = [{ date: '2026-12-01', index: 4 }];
        mockSaveError = new Error('disk full');
        const kaza = load();
        expect((await kaza.loadKaza()).aksam).toBe(1);
        mockSaveError = null;
        expect((await kaza.loadKaza()).aksam).toBe(1);
        expect((await kaza.loadKazaTally()).owed.aksam).toBe(1);
    });

    it('are not taken into another user being viewed', async () => {
        mockViewAs = true;
        mockMissed = [{ date: '2026-12-01', index: 0 }];
        const kaza = load();
        expect(await kaza.loadKaza()).toEqual(zero);
        await kaza.updateKaza(counts => ({ ...counts, sabah: 2 }));
        expect((await kaza.makeUpOne('sabah')).sabah).toBe(1);
        expect(mockMakeUp).not.toHaveBeenCalled();
    });
});

describe('making one up', () => {
    it('takes one off and stops reminding of the oldest such prayer only', async () => {
        mockMissed = [{ date: '2026-12-05', index: 0 }, { date: '2026-12-02', index: 0 }];
        const kaza = load();
        expect((await kaza.makeUpOne('sabah')).sabah).toBe(1);
        expect(mockMakeUp.mock.calls).toEqual([['2026-12-02', 0]]);
        // It is not subtracted a second time for having left the notification list
        expect((await kaza.loadKaza()).sabah).toBe(1);
    });

    it('a fast or vitir has no notification entry, and zero stays zero', async () => {
        mockMissed = [{ date: '2026-12-02', index: 0 }];
        const kaza = load();
        await kaza.updateKaza(counts => ({ ...counts, oruc: 2 }));
        expect((await kaza.makeUpOne('oruc')).oruc).toBe(1);
        expect((await kaza.makeUpOne('vitir')).vitir).toBe(0);
        expect((await kaza.loadKazaTally()).madeUp.vitir).toBe(0);
        expect(mockMakeUp).not.toHaveBeenCalled();
    });
});

it('merging the account tally keeps the larger numbers and saves only a change', async () => {
    const kaza = load();
    await kaza.updateKaza(counts => ({ ...counts, sabah: 3 }));
    const listener = jest.fn();
    kaza.subscribeKaza(listener);
    await kaza.mergeRemoteKaza(await kaza.loadKazaTally());
    expect(listener).not.toHaveBeenCalled();
    await kaza.mergeRemoteKaza({ owed: { ...zero, sabah: 1, ogle: 4 }, madeUp: { ...zero, sabah: 1 } });
    expect(listener).toHaveBeenCalledWith({ ...zero, sabah: 2, ogle: 4 });
});

it('turns a span or a date range into days of every prayer', () => {
    const { daysOfSpan, daysBetween, withPrayerDays } = load();
    expect(daysOfSpan(1, 2, 3)).toBe(428);
    expect(daysOfSpan(0, 0, -5)).toBe(0);
    expect(daysBetween(new Date(2026, 0, 1), new Date(2026, 0, 1))).toBe(1);
    expect(daysBetween(new Date(2026, 0, 1), new Date(2026, 11, 31))).toBe(365);
    expect(daysBetween(new Date(2026, 0, 2), new Date(2025, 11, 30))).toBe(0);
    expect(withPrayerDays({ ...zero, sabah: 1, oruc: 7 }, 10)).toEqual({ sabah: 11, ogle: 10, ikindi: 10, aksam: 10, yatsi: 10, vitir: 10, oruc: 7 });
});
