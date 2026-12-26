import type { FastingKazaDoc } from '@/services/fastingKazaSync';

const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockReadError) throw mockReadError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/services/prayerTimes', () => ({ getMissedPrayers: () => [], makeUpMissedPrayer: () => { } }));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/fastingKazaSync') as typeof import('@/services/fastingKazaSync'),
    ...require('@/services/threeMonths') as typeof import('@/services/threeMonths'),
    ...require('@/services/kazaTracker') as typeof import('@/services/kazaTracker'),
    ...require('@/services/deviceAccount') as typeof import('@/services/deviceAccount'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const ACCOUNT = 'users/u1/data/fastingKaza';
const DAY = '2027-01-05';
const OTHER_DAY = '2027-01-06';
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
const account = (app: ReturnType<typeof load>) => app.fs.read(ACCOUNT) as FastingKazaDoc;

/** The account as another device left it */
const theirs = { fasting: { fasts: { [OTHER_DAY]: 'fasted' }, plans: {}, edited: { [OTHER_DAY]: 100 } }, kaza: { owed: { sabah: 7 }, madeUp: {} } };

/** One fast marked and two prayers owed on this device */
const useDevice = async (app: ReturnType<typeof load>) => {
    await app.saveThreeMonths(app.withFastMark(await app.loadThreeMonths(), DAY, 'fasted', 100).state);
    await app.updateKaza(counts => ({ ...counts, ogle: 2 }));
};

beforeEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    mockStore.clear();
    mockReadError = null;
});

describe('fasting log and kaza tracker and the account', () => {
    it('does nothing signed out', async () => {
        const app = load();
        app.startFastingKazaSync(null)();
        await useDevice(app);
        await settle();
        expect(app.fs.writes).toEqual([]);
    });

    it('joins the device and the account, losing neither', async () => {
        const app = load();
        app.fs.seed(ACCOUNT, theirs);
        await useDevice(app);
        app.startFastingKazaSync('u1');
        await settle();
        expect(account(app).fasting.fasts).toEqual({ [DAY]: 'fasted', [OTHER_DAY]: 'fasted' });
        expect(account(app).kaza.owed).toMatchObject({ sabah: 7, ogle: 2 });
        expect((await app.loadThreeMonths()).fasts).toEqual({ [DAY]: 'fasted', [OTHER_DAY]: 'fasted' });
        expect((await app.loadKazaTally()).owed).toMatchObject({ sabah: 7, ogle: 2 });
    });

    it('sends nothing before the server copy has been seen', async () => {
        const app = load();
        app.fs.seed(ACCOUNT, theirs);
        app.fs.control.offline = true;
        app.startFastingKazaSync('u1');
        await useDevice(app);
        await settle();
        expect(app.fs.writes).toEqual([]);
        app.fs.control.offline = false;
        app.fs.emit(ACCOUNT);
        await settle();
        expect(account(app).kaza.owed).toMatchObject({ sabah: 7, ogle: 2 });
    });

    it('sends changes made here, and takes those made elsewhere without sending them back', async () => {
        const app = load();
        app.startFastingKazaSync('u1');
        await settle();
        await useDevice(app);
        await settle();
        expect(account(app).kaza.owed.ogle).toBe(2);
        const sent = account(app);
        app.fs.seed(ACCOUNT, { ...sent, kaza: { ...sent.kaza, madeUp: { ...sent.kaza.madeUp, ogle: 1 } } });
        const writes = app.fs.writes.length;
        await settle();
        expect((await app.loadKazaTally()).madeUp.ogle).toBe(1);
        expect(app.fs.writes).toHaveLength(writes);
    });

    it('sends again what a failed write left behind, and until then does not count as sent', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const app = load();
        app.startFastingKazaSync('u1');
        await settle();
        app.fs.control.fail = op => (op === 'set' ? new Error('unavailable') : undefined);
        await useDevice(app);
        await settle();
        expect(await app.flushBeforeSignOut()).toBe(false);
        expect(logged).toHaveBeenCalled();
        app.fs.control.fail = () => undefined;
        expect(await app.flushBeforeSignOut()).toBe(true);
        expect(account(app).fasting.fasts).toEqual({ [DAY]: 'fasted' });
    });

    it('does not send an empty log when the device copy cannot be read', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        const app = load();
        app.fs.seed(ACCOUNT, theirs);
        app.startFastingKazaSync('u1');
        await settle();
        const sent = app.fs.writes.length;
        mockReadError = new Error('locked');
        expect(await app.flushBeforeSignOut()).toBe(false);
        expect(app.fs.writes).toHaveLength(sent);
        expect(account(app).fasting.fasts).toEqual({ [OTHER_DAY]: 'fasted' });
    });

    it('does not bring back an account copy that was deleted', async () => {
        const app = load();
        app.startFastingKazaSync('u1');
        await settle();
        app.fs.seed(ACCOUNT, null);
        await settle();
        await useDevice(app);
        await settle();
        expect(app.fs.docs.has(ACCOUNT)).toBe(false);
        expect((await app.loadThreeMonths()).fasts).toEqual({ [DAY]: 'fasted' });
    });

    it('stops sending once stopped', async () => {
        const app = load();
        const stop = app.startFastingKazaSync('u1');
        await settle();
        stop();
        const writes = app.fs.writes.length;
        await useDevice(app);
        await settle();
        expect(app.fs.writes).toHaveLength(writes);
    });
});
