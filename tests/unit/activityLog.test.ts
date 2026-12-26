export { };

const mockAuth: { currentUser: { uid: string } | null } = { currentUser: null };

jest.mock('@/services/firebase', () => ({ db: {}, auth: mockAuth }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@/services/kazaTracker', () => ({ updateKaza: jest.fn() }));

const load = () => ({
    ...require('@/services/activityLog') as typeof import('@/services/activityLog'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const YEAR = 'users/u1/activity/2026';

beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 10, 12), doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
    jest.resetModules();
    mockAuth.currentUser = { uid: 'u1' };
});
afterEach(() => jest.useRealTimers());

describe('the activity log', () => {
    it('writes what was gathered in one go, added to what other devices counted', async () => {
        const { logPageRead, logListen, logDhikr, fs } = load();
        fs.seed(YEAR, { days: { '2026-12-10': { p: 5 }, '2026-12-09': { p: 1 } }, readBySurah: { 2: 5 } });
        logPageRead(2);
        logPageRead(2);
        logPageRead(undefined);
        logListen(36, 10.4);
        logListen(36, 0);
        logDhikr();
        logDhikr(32);
        expect(fs.writes).toEqual([]);
        await jest.advanceTimersByTimeAsync(30_000);
        expect(fs.writes).toHaveLength(1);
        expect(fs.read(YEAR)).toEqual({
            days: { '2026-12-10': { p: 8, l: 10, d: 33 }, '2026-12-09': { p: 1 } },
            readBySurah: { 2: 7 },
            listenBySurah: { 36: 10 },
        });
    });

    it('puts each day in its own year', async () => {
        const { logDhikr, flushActivityLog, fs } = load();
        jest.setSystemTime(new Date(2026, 11, 31, 23, 59));
        logDhikr(3);
        jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
        logDhikr(4);
        await flushActivityLog();
        expect(fs.read(YEAR).days).toEqual({ '2026-12-31': { d: 3 } });
        expect(fs.read('users/u1/activity/2027').days).toEqual({ '2027-01-01': { d: 4 } });
    });

    it('does not write one batch twice', async () => {
        const { logDhikr, flushActivityLog, fs } = load();
        logDhikr(3);
        await flushActivityLog();
        await flushActivityLog();
        await jest.advanceTimersByTimeAsync(60_000);
        expect(fs.read(YEAR).days['2026-12-10'].d).toBe(3);
    });

    it('logs nothing signed out, and drops what was not written before signing out', async () => {
        const { logPageRead, logListen, logDhikr, flushActivityLog, fs } = load();
        logDhikr(3);
        mockAuth.currentUser = null;
        await flushActivityLog();
        logPageRead(1);
        logListen(1, 5);
        logDhikr();
        mockAuth.currentUser = { uid: 'u2' };
        await flushActivityLog();
        expect(fs.writes).toEqual([]);
    });

    it('goes on after a write that fails', async () => {
        const { logDhikr, flushActivityLog, fs } = load();
        fs.control.offline = true;
        logDhikr(3);
        await expect(flushActivityLog()).resolves.toBeUndefined();
        fs.control.offline = false;
        logDhikr(2);
        await jest.advanceTimersByTimeAsync(30_000);
        expect(fs.read(YEAR).days['2026-12-10'].d).toBe(2);
    });
});
