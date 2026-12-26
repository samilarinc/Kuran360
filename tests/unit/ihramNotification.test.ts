import type { UmrahProgress } from '@/services/umrahProgress';

const KEY = '@umrah_progress';
const mockStore = new Map<string, string>();
const mockNative = { show: jest.fn(), pause: jest.fn(), hide: jest.fn() };
const mockTracking = { active: false };
const mockTrackingListeners = new Set<() => void>();
const mockPlatform = { OS: 'android' };
let mockAppState: (state: string) => void = () => {};
const mockModule: { IhramNotificationNative: typeof mockNative | null } = { IhramNotificationNative: mockNative };
const mockPermission = jest.fn(async () => true);

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
}));
jest.mock('react-native', () => ({
    Platform: mockPlatform,
    AppState: { addEventListener: (_: string, listener: (state: string) => void) => { mockAppState = listener; return { remove: () => { mockAppState = () => {}; } }; } },
}));
jest.mock('@/i18n', () => ({
    __esModule: true,
    default: { t: (key: string, values?: { step?: string }) => (values?.step ? `${key}(${values.step})` : key), on: jest.fn(), off: jest.fn() },
}));
jest.mock('@/services/prayerTimes', () => ({ requestNotificationPermission: () => mockPermission() }));
jest.mock('@/services/lapTracking', () => ({
    getLapTracking: () => mockTracking,
    subscribeLapTracking: (listener: () => void) => { mockTrackingListeners.add(listener); return () => mockTrackingListeners.delete(listener); },
}));
jest.mock('../../modules/ihram-notification', () => mockModule);

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => { setImmediate(resolve); }); };
const start = async (stored: Partial<UmrahProgress> = {}) => {
    mockStore.set(KEY, JSON.stringify({ tawafCount: 0, sayCount: 0, isIhram: true, ihramStartedAt: 1, ...stored }));
    const service = require('@/services/ihramNotification') as typeof import('@/services/ihramNotification');
    const { updateUmrahProgress } = require('@/services/umrahProgress') as typeof import('@/services/umrahProgress');
    const stop = service.startIhramNotification();
    await settle();
    const change = async (next: Partial<UmrahProgress>) => {
        await updateUmrahProgress(current => ({ ...current, ...next }));
        await settle();
    };
    return { ...service, stop, change };
};
const count = async (active: boolean) => {
    mockTracking.active = active;
    mockTrackingListeners.forEach(listener => listener());
    await settle();
};
const lastText = () => mockNative.show.mock.calls.at(-1)?.[0].text;
const step = (name: string) => `ihramNotification.next(umrahProgressScreen.ihram.steps.${name})`;

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockStore.clear();
    mockTrackingListeners.clear();
    mockTracking.active = false;
    mockPlatform.OS = 'android';
    mockModule.IhramNotificationNative = mockNative;
});

describe('the ihram notification', () => {
    it('appears on entering ihram and goes with it', async () => {
        const { change } = await start({ isIhram: false, ihramStartedAt: undefined });
        expect(mockNative.show).not.toHaveBeenCalled();
        await change({ isIhram: true, ihramStartedAt: 5 });
        expect(lastText()).toBe(step('talbiyah'));
        mockNative.hide.mockClear();
        await change({ isIhram: false, ihramStartedAt: undefined });
        expect(mockNative.hide).toHaveBeenCalledTimes(1);
    });

    it('follows the steps, and stays as it is when nothing in it changes', async () => {
        const { change } = await start();
        await change({ talbiyahDone: true });
        expect(lastText()).toBe(step('tawaf'));
        expect(mockNative.show.mock.calls.at(-1)?.[0].bigText).toContain('Lebbeyk');
        await change({ tawafCount: 7 });
        expect(lastText()).toBe(step('prayer'));
        expect(mockNative.show.mock.calls.at(-1)?.[0].bigText).not.toContain('Lebbeyk');
        const shown = mockNative.show.mock.calls.length;
        await change({ tawafUncertain: true });
        expect(mockNative.show).toHaveBeenCalledTimes(shown);
    });

    it('gives way to the lap counter from before it starts until it has stopped', async () => {
        const { change } = await start({ talbiyahDone: true });
        mockNative.show.mockClear();
        await change({ tawafTracking: true });
        expect(mockNative.pause).toHaveBeenCalledTimes(1);
        await count(true);
        await change({ tawafCount: 7 });
        await count(false);
        expect(mockNative.show).not.toHaveBeenCalled();
        await change({ tawafTracking: false });
        expect(mockNative.pause).toHaveBeenCalledTimes(1);
        expect(lastText()).toBe(step('prayer'));
    });

    it('gives way to the sa\'y counter too', async () => {
        const { change } = await start({ talbiyahDone: true, tawafCount: 7, prayerDone: true });
        mockNative.show.mockClear();
        await change({ sayTracking: true });
        await change({ sayCount: 3 });
        expect(mockNative.pause).toHaveBeenCalledTimes(1);
        expect(mockNative.show).not.toHaveBeenCalled();
    });

    it('is not held back by a counter the app was closed under', async () => {
        await start({ tawafTracking: true, tawafCount: 2 });
        expect(mockNative.pause).not.toHaveBeenCalled();
        expect(lastText()).toBe(step('tawaf'));
    });

    it('does not appear for an old switch left on', async () => {
        await start({ ihramStartedAt: undefined });
        expect(mockNative.show).not.toHaveBeenCalled();
    });

    it('is shown again when the app opens, but not while counting', async () => {
        await start();
        mockAppState('active');
        await settle();
        expect(mockNative.show).toHaveBeenCalledTimes(2);
        await count(true);
        mockAppState('active');
        await settle();
        expect(mockNative.show).toHaveBeenCalledTimes(2);
    });

    it('ends up hidden when ihram ends while its texts are being read', async () => {
        const { change } = await start({ isIhram: false, ihramStartedAt: undefined });
        const { updateUmrahProgress } = require('@/services/umrahProgress') as typeof import('@/services/umrahProgress');
        await Promise.all([
            updateUmrahProgress(current => ({ ...current, isIhram: true, ihramStartedAt: 5 })),
            updateUmrahProgress(current => ({ ...current, isIhram: false })),
        ]);
        await settle();
        const order = [mockNative.show, mockNative.hide].map(call => call.mock.invocationCallOrder.at(-1) ?? 0);
        expect(order[1]).toBeGreaterThan(order[0]);
        await change({});
        expect(mockNative.show.mock.calls.length).toBeLessThanOrEqual(1);
    });

    it('on iOS only tells a change of the step', async () => {
        mockPlatform.OS = 'ios';
        const { change } = await start({ talbiyahDone: true });
        mockNative.show.mockClear();
        await change({ tawafCount: 1 });
        await count(true);
        await count(false);
        expect(mockNative.show).not.toHaveBeenCalled();
        await change({ tawafCount: 7 });
        expect(mockNative.show).toHaveBeenCalledTimes(1);
    });

    it('asks for the permission and shows it once given', async () => {
        const { allowIhramNotification } = await start();
        await allowIhramNotification();
        await settle();
        expect(mockNative.show).toHaveBeenCalledTimes(2);
        mockPermission.mockResolvedValueOnce(false);
        await allowIhramNotification();
        await settle();
        expect(mockNative.show).toHaveBeenCalledTimes(2);
    });

    it('does nothing without the module', async () => {
        mockModule.IhramNotificationNative = null;
        const { allowIhramNotification } = await start();
        await allowIhramNotification();
        expect(mockPermission).not.toHaveBeenCalled();
    });

    it('stops following when told to', async () => {
        const { change, stop } = await start();
        stop();
        mockNative.show.mockClear();
        await change({ talbiyahDone: true });
        expect(mockNative.show).not.toHaveBeenCalled();
    });
});
