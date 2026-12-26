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
    ...require('@/services/tawafTracking') as typeof import('@/services/tawafTracking'),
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
        const { startTawafTracking, getTawafTracking, loadUmrahProgress } = load();
        await startTawafTracking(0);
        expect((await loadUmrahProgress()).tawafTracking).toBe(true);
        await walk(-60, 7 * 360 + 30);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 7, tawafUncertain: false, tawafTracking: false });
        expect(mockNative.announce).toHaveBeenLastCalledWith('tawafTracking.finishedTitle', 'tawafTracking.finishedText', 'finished');
        expect(getTawafTracking().active).toBe(false);
    });

    it('keeps an earlier doubt when continuing, up to the last lap', async () => {
        store({ tawafCount: 5, tawafUncertain: true });
        const { startTawafTracking, loadUmrahProgress } = load();
        await startTawafTracking(5);
        await walk(-60, 2 * 360 + 30);
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 7, tawafUncertain: true });
        expect(mockNative.announce).toHaveBeenLastCalledWith('tawafTracking.lapDone', 'tawafTracking.checkCount', 'uncertain');
        expect(mockNative.announce).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'finished');
    });

    it('forgets the doubt with a new tawaf', async () => {
        store({ tawafCount: 4, tawafUncertain: true });
        const { startTawafTracking, loadUmrahProgress } = load();
        await startTawafTracking(0);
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
        const { startTawafTracking, stopTawafTracking, getTawafTracking } = load();
        let grant = (_: { granted: boolean }) => { };
        mockPermission.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
        const start = startTawafTracking(0);
        await stopTawafTracking();
        grant({ granted: true });
        await start;
        expect(mockNative.start).not.toHaveBeenCalled();
        expect(getTawafTracking().active).toBe(false);
    });

    it('asks for the precise location', async () => {
        const { startTawafTracking, getTawafTracking } = load();
        mockNative.isPrecise.mockReturnValueOnce(false);
        await startTawafTracking(0);
        expect(getTawafTracking()).toMatchObject({ active: false, error: 'imprecise' });
    });

    it('says so when the service stops by itself', async () => {
        const { startTawafTracking, getTawafTracking, loadUmrahProgress } = load();
        await startTawafTracking(0);
        mockEmit.onStopped();
        await settle();
        expect(getTawafTracking()).toMatchObject({ active: false, error: 'interrupted' });
        expect(await loadUmrahProgress()).toMatchObject({ tawafTracking: false, tawafUncertain: true });
    });

    it('says so at the next launch when the app was closed while counting', async () => {
        store({ tawafCount: 2, tawafTracking: true });
        const { checkInterruptedTracking, getTawafTracking, loadUmrahProgress } = load();
        await checkInterruptedTracking();
        expect(getTawafTracking().error).toBe('interrupted');
        expect(await loadUmrahProgress()).toMatchObject({ tawafCount: 2, tawafTracking: false, tawafUncertain: true });
    });

    it('stops after minutes away from the mosque', async () => {
        const { startTawafTracking, getTawafTracking } = load();
        await startTawafTracking(0);
        const away = { latitude: 21.43, longitude: 39.82, accuracy: 8 };
        for (let second = 0; second <= 290; second += 10) mockEmit.onLocation({ time: second * 1000, ...away });
        expect(getTawafTracking()).toMatchObject({ active: true, status: 'far' });
        mockEmit.onLocation({ time: 301_000, ...away });
        await settle();
        expect(getTawafTracking()).toMatchObject({ active: false, error: 'far' });
        expect(mockNative.stop).toHaveBeenCalled();
    });
});
