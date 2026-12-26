import type { PersonalHatim } from '@/services/personalHatimMerge';

const mockStore = new Map<string, string>();
let mockAppState: (state: string) => void = () => { };

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('react-native', () => ({
    Platform: { OS: 'android' },
    AppState: {
        addEventListener: (_type: string, listener: (state: string) => void) => {
            mockAppState = listener;
            return { remove: () => { mockAppState = () => { }; } };
        },
    },
}));
jest.mock('@/services/kazaTracker', () => ({ updateKaza: jest.fn() }));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/personalHatimSync') as typeof import('@/services/personalHatimSync'),
    ...require('@/services/personalHatim') as typeof import('@/services/personalHatim'),
    ...require('@/services/deviceAccount') as typeof import('@/services/deviceAccount'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const ACCOUNT = 'users/u1/data/personalHatims';
const remote = (id: string, read = 0): PersonalHatim =>
    ({ id, title: id, startedAt: '2026-12-01', read, createdAt: 100, ...(read && { readAt: 200 }) });
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };

beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
    jest.resetModules();
    jest.restoreAllMocks();
    mockStore.clear();
});
afterEach(() => jest.useRealTimers());

/** Signed in, with one hatim already in the account */
const started = async () => {
    const app = load();
    const stop = app.startPersonalHatimSync('u1');
    await settle();
    const hatim = await app.createPersonalHatim('Mine');
    await settle();
    const account = () => app.fs.read(ACCOUNT).hatims.find((h: PersonalHatim) => h.id === hatim.id);
    return { ...app, stop, hatim, account };
};

describe('personal hatims and the account', () => {
    it('joins what was made signed out with what the account holds', async () => {
        const { startPersonalHatimSync, createPersonalHatim, getPersonalHatims, fs } = load();
        fs.seed(ACCOUNT, { hatims: [remote('theirs', 12)], deleted: {} });
        const own = await createPersonalHatim('Own');
        startPersonalHatimSync('u1');
        await settle();
        const ids = [own.id, 'theirs'].sort();
        expect(fs.read(ACCOUNT).hatims.map((h: PersonalHatim) => h.id).sort()).toEqual(ids);
        expect((await getPersonalHatims()).map(h => h.id).sort()).toEqual(ids);
    });

    it('sends nothing before the server copy has been seen', async () => {
        const { startPersonalHatimSync, createPersonalHatim, fs } = load();
        fs.seed(ACCOUNT, { hatims: [remote('theirs', 12)], deleted: {} });
        fs.control.offline = true;
        startPersonalHatimSync('u1');
        await createPersonalHatim('Own');
        await settle();
        expect(fs.writes).toEqual([]);
        expect(fs.read(ACCOUNT).hatims).toHaveLength(1);
    });

    it('sends pages read while reading together, a little later', async () => {
        const { hatim, account, markPersonalHatimPage, fs } = await started();
        const sent = fs.writes.length;
        await markPersonalHatimPage(hatim.id, 1);
        await markPersonalHatimPage(hatim.id, 2);
        await settle();
        expect(account().read).toBe(0);
        jest.advanceTimersByTime(20_000);
        await settle();
        expect(account().read).toBe(2);
        expect(fs.writes).toHaveLength(sent + 1);
    });

    it('sends waiting pages at once when the app goes to the background', async () => {
        const { hatim, account, markPersonalHatimPage } = await started();
        await markPersonalHatimPage(hatim.id, 1);
        mockAppState('active');
        await settle();
        expect(account().read).toBe(0);
        mockAppState('background');
        await settle();
        expect(account().read).toBe(1);
    });

    it('sends waiting pages before signing out', async () => {
        const { hatim, account, markPersonalHatimPage, flushBeforeSignOut } = await started();
        await markPersonalHatimPage(hatim.id, 1);
        expect(await flushBeforeSignOut()).toBe(true);
        expect(account().read).toBe(1);
    });

    it('takes a deletion from another device', async () => {
        const { hatim, getPersonalHatims, fs } = await started();
        fs.seed(ACCOUNT, { hatims: [], deleted: { [hatim.id]: Date.now() } });
        await settle();
        expect(await getPersonalHatims()).toEqual([]);
        expect(fs.read(ACCOUNT).hatims).toEqual([]);
    });

    it('sends again what a failed write left behind, and until then does not count as sent', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const { hatim, account, setPersonalHatimRead, flushBeforeSignOut, fs } = await started();
        fs.control.fail = op => (op === 'set' ? new Error('unavailable') : undefined);
        await setPersonalHatimRead(hatim.id, 30);
        await settle();
        expect(await flushBeforeSignOut()).toBe(false);
        expect(logged).toHaveBeenCalled();
        fs.control.fail = () => undefined;
        expect(await flushBeforeSignOut()).toBe(true);
        expect(account().read).toBe(30);
    });

    it('does not bring back an account copy that was deleted', async () => {
        const { createPersonalHatim, getPersonalHatims, fs } = await started();
        fs.seed(ACCOUNT, null);
        await settle();
        await createPersonalHatim('After');
        await settle();
        expect(fs.docs.has(ACCOUNT)).toBe(false);
        expect(await getPersonalHatims()).toHaveLength(2);
    });

    it('sends nothing after it is stopped, waiting pages included', async () => {
        const { hatim, stop, markPersonalHatimPage, getPersonalHatims, fs } = await started();
        const sent = fs.writes.length;
        await markPersonalHatimPage(hatim.id, 1);
        stop();
        jest.advanceTimersByTime(60_000);
        mockAppState('background');
        await settle();
        expect(fs.writes).toHaveLength(sent);
        // ...and the page stays on the device for the next sign-in
        expect((await getPersonalHatims())[0].read).toBe(1);
    });
});
