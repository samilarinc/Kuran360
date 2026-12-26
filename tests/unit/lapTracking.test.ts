import type { UmrahProgress } from '@/services/umrahProgress';
import { placeAt } from './tawafSimulation';

const KEY = '@umrah_progress';
const mockStore = new Map<string, string>();
const mockEmit: Record<string, (event?: unknown) => void> = {};
const mockNative = {
    start: jest.fn(async () => { }),
    stop: jest.fn(async () => { }),
    isPrecise: jest.fn(() => true),
    announce: jest.fn(),
    addListener: jest.fn((name: string, listener: (event?: unknown) => void) => {
        mockEmit[name] = listener;
        return { remove: () => { delete mockEmit[name]; } };
    }),
};
const mockPermission = jest.fn(async () => ({ granted: true }));

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android', isTV: false } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: {} }));
jest.mock('expo-location', () => ({ requestForegroundPermissionsAsync: () => mockPermission() }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/services/prayerTimes', () => ({ requestNotificationPermission: async () => true }));
jest.mock('../../modules/tawaf-tracker', () => ({ TawafNative: mockNative }));

const load = () => ({
    ...require('@/services/lapTracking') as typeof import('@/services/lapTracking'),
    ...require('@/services/umrahProgress') as typeof import('@/services/umrahProgress'),
});
const store = (progress: Partial<UmrahProgress>) => mockStore.set(KEY, JSON.stringify({ sayCount: 0, isIhram: false, ...progress }));
const settle = () => new Promise(resolve => { setImmediate(resolve); });

/** Walks with exact locations, letting every lap be stored. */
const walk = async (from: number, to: number) => {
    for (let angle = from; angle <= to; angle += 2) {
        mockEmit.onLocation?.({ time: (angle - from) * 500, ...placeAt(30, angle), accuracy: 4 });
        if (angle % 90 === 0) await settle();
    }
    await settle();
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockStore.clear();
});

describe('automatic tawaf counting', () => {
    it('counts a clean tawaf and says it is complete', async () => {
        const { startLapTracking, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        expect((await loadUmrahProgress()).tawafTracking).toBe(true);
        await walk(-60, 7 * 360 + 30);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 7, tawafUncertain: false, tawafTracking: false });
        expect(mockNative.announce).toHaveBeenLastCalledWith('lapTracking.tawaf.finished', 'lapTracking.finishedText', 'finished');
        expect(getLapTracking().active).toBe(false);
    });

    it('starts over when the user says they are at the line, until a lap is counted', async () => {
        const { startLapTracking, beginLapsAtStart, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        expect(getLapTracking().canBegin).toBe(true);
        await walk(20, 60);
        expect((await loadUmrahProgress()).tawafUncertain).toBe(true);
        await beginLapsAtStart();
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 0, tawafUncertain: false, tawafTracking: true });
        expect(getLapTracking().canBegin).toBe(false);
    });

    it('keeps an earlier doubt when continuing, up to the last lap', async () => {
        store({ tawafCount: 5, tawafUncertain: true });
        const { startLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 5);
        await walk(-60, 2 * 360 + 30);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 7, tawafUncertain: true });
        expect(mockNative.announce).toHaveBeenLastCalledWith('lapTracking.lapDone', 'lapTracking.checkCount', 'uncertain');
        expect(mockNative.announce).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'finished');
    });

    it('counts to the end and stops when the phone fails to announce or to stop', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        mockNative.announce.mockImplementation(() => { throw new Error('announce'); });
        mockNative.stop.mockImplementation(async () => { throw new Error('stop'); });
        const { startLapTracking, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        await walk(-60, 7 * 360 + 30);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 7, tawafTracking: false });
        expect(getLapTracking().active).toBe(false);
        expect(mockNative.stop).toHaveBeenCalled();
        mockNative.announce.mockImplementation(() => { });
        mockNative.stop.mockImplementation(async () => { });
        logged.mockRestore();
    });

    it('goes on storing changes after one that failed', async () => {
        const { updateUmrahProgress } = load();
        await expect(updateUmrahProgress(() => { throw new Error('change'); })).rejects.toThrow('change');
        expect((await updateUmrahProgress(progress => ({ ...progress, tawafCount: 1 }))).tawafCount).toBe(1);
    });

    it('forgets the doubt with a new tawaf', async () => {
        store({ tawafCount: 4, tawafUncertain: true });
        const { startLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 0, tawafUncertain: false });
    });

    it('notes when the count last changed, also over data from before that', async () => {
        store({ tawafCount: 3 });
        const { loadUmrahProgress, updateUmrahProgress } = load();
        expect((await loadUmrahProgress()).tawafChangedAt).toBeUndefined();
        expect((await updateUmrahProgress(progress => ({ ...progress, sayCount: 1 }))).tawafChangedAt).toBeUndefined();
        const { tawafChangedAt } = await updateUmrahProgress(progress => ({ ...progress, tawafCount: 4 }));
        expect(Date.now() - tawafChangedAt!).toBeLessThan(5000);
    });

    it('does not start after a stop while it was waiting for the permission', async () => {
        const { startLapTracking, stopLapTracking, getLapTracking } = load();
        let grant = (_: { granted: boolean }) => { };
        mockPermission.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
        const start = startLapTracking('tawaf', 0);
        await stopLapTracking();
        grant({ granted: true });
        await start;
        expect(mockNative.start).not.toHaveBeenCalled();
        expect(getLapTracking().active).toBe(false);
    });

    it('asks for the precise location', async () => {
        const { startLapTracking, getLapTracking } = load();
        mockNative.isPrecise.mockReturnValueOnce(false);
        await startLapTracking('tawaf', 0);
        expect(getLapTracking()).toMatchObject({ active: false, error: 'imprecise' });
    });

    it('says so when the service stops by itself', async () => {
        const { startLapTracking, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        mockEmit.onStopped();
        await settle();
        expect(getLapTracking()).toMatchObject({ active: false, error: 'interrupted' });
        expect(await loadUmrahProgress()).toMatchObject({ tawafTracking: false, tawafUncertain: true });
    });

    it('says so at the next launch when the app was closed while counting', async () => {
        store({ tawafCount: 2, tawafTracking: true });
        const { checkInterruptedTracking, getLapTracking, loadUmrahProgress } = load();
        await checkInterruptedTracking();
        expect(getLapTracking().error).toBe('interrupted');
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 2, tawafTracking: false, tawafUncertain: true });
    });

    it('stops after minutes away from the mosque', async () => {
        const { startLapTracking, getLapTracking } = load();
        await startLapTracking('tawaf', 0);
        const away = { latitude: 21.43, longitude: 39.82, accuracy: 8 };
        for (let second = 0; second <= 290; second += 10) mockEmit.onLocation({ time: second * 1000, ...away });
        expect(getLapTracking()).toMatchObject({ active: true, status: 'far' });
        mockEmit.onLocation({ time: 301_000, ...away });
        await settle();
        expect(getLapTracking()).toMatchObject({ active: false, error: 'far' });
        expect(mockNative.stop).toHaveBeenCalled();
    });
});

describe('automatic sa\'y counting', () => {
    /** Walks to and fro, 500 steps a leg, with a half turn and a short stop at each end. */
    const walkSay = async (legs: number) => {
        let time = 0;
        const second = (turn: number, steps: number) => { mockEmit.onMotion?.({ time: (time += 1000), turn, steps, seconds: 1 }); };
        for (let leg = 0; leg < legs; leg++) {
            for (let i = 0; i < 250; i++) second(0, 2);
            await settle();
            for (let i = 0; i < 20; i++) second(9, 0);
        }
        for (let i = 0; i < 150; i++) second(0, 0);
        await settle();
    };

    it('counts into its own count and leaves the tawaf alone', async () => {
        store({ tawafCount: 7 });
        const { startLapTracking, beginLapsAtStart, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('say', 0);
        expect(await loadUmrahProgress()).toMatchObject({ sayTracking: true, tawafCount: 7 });
        await beginLapsAtStart();
        await walkSay(7);
        expect(await loadUmrahProgress()).toMatchObject({ sayCount: 7, tawafCount: 7, sayTracking: false });
        expect(getLapTracking().active).toBe(false);
    });

    it('does not need the precise location', async () => {
        const { startLapTracking, getLapTracking, stopLapTracking } = load();
        mockNative.isPrecise.mockReturnValue(false);
        await startLapTracking('say', 0);
        expect(getLapTracking()).toMatchObject({ active: true, counter: 'say' });
        await stopLapTracking();
        mockNative.isPrecise.mockReturnValue(true);
    });

    it('says so on a phone that sends no motion', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate'] });
        try {
            const { startLapTracking, getLapTracking } = load();
            await startLapTracking('say', 0);
            jest.advanceTimersByTime(16_000);
            await settle();
            expect(getLapTracking()).toMatchObject({ active: false, counter: 'say', error: 'noMotion' });
        } finally {
            jest.useRealTimers();
        }
    });

    it('takes over from a tawaf still being counted, and a stop meant for the other one does nothing', async () => {
        const { startLapTracking, stopLapTracking, getLapTracking, loadUmrahProgress } = load();
        await startLapTracking('tawaf', 0);
        await startLapTracking('say', 0);
        expect(await loadUmrahProgress()).toMatchObject({ tawafTracking: false, sayTracking: true });
        await stopLapTracking('tawaf');
        expect(getLapTracking()).toMatchObject({ active: true, counter: 'say' });
        await stopLapTracking('say');
        expect(getLapTracking().active).toBe(false);
    });

    it('is told about at the next launch when the app was closed under it', async () => {
        store({ tawafCount: 7, sayCount: 3, sayTracking: true });
        const { checkInterruptedTracking, getLapTracking, loadUmrahProgress } = load();
        await checkInterruptedTracking();
        expect(getLapTracking()).toMatchObject({ counter: 'say', error: 'interrupted' });
        const progress = await loadUmrahProgress();
        expect(progress).toMatchObject({ sayCount: 3, sayTracking: false, sayUncertain: true });
        expect(progress.tawafUncertain).toBeFalsy();
    });

    it('listens once, also when started twice while taking over', async () => {
        const { startLapTracking, stopLapTracking } = load();
        await startLapTracking('tawaf', 0);
        mockNative.addListener.mockClear();
        await Promise.all([startLapTracking('say', 0), startLapTracking('say', 0), stopLapTracking('tawaf')]);
        expect(mockNative.addListener).toHaveBeenCalledTimes(3);
        await stopLapTracking();
        expect(Object.keys(mockEmit)).toHaveLength(0);
    });

    it('settles the doubt with a correction by hand', async () => {
        store({ tawafCount: 7, tawafUncertain: true, sayCount: 6, sayUncertain: true });
        const { changeLapsByHand, loadUmrahProgress } = load();
        expect(await changeLapsByHand('say', 1)).toBe(7);
        expect(await loadUmrahProgress()).toMatchObject({ sayCount: 7, sayUncertain: false, tawafUncertain: true });
        expect(await changeLapsByHand('say', 1)).toBe(7);
    });

    it('stops at the seventh lap added by hand and shows the others in the notification', async () => {
        store({ sayCount: 5 });
        const { startLapTracking, changeLapsByHand, getLapTracking } = load();
        await startLapTracking('say', 5);
        await changeLapsByHand('say', 1);
        expect(mockNative.start).toHaveBeenCalledTimes(2);
        expect(getLapTracking().active).toBe(true);
        await changeLapsByHand('say', 1);
        expect(getLapTracking().active).toBe(false);
    });
});
