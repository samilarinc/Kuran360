import type { MyVersesEntry } from '@/services/myVersesMerge';

const mockStore = new Map<string, string>();

jest.mock('@/data/myVersesPresets', () => ({ withoutReadyPassages: (list: unknown[]) => list }));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/myVersesSync') as typeof import('@/services/myVersesSync'),
    ...require('@/services/myVerses') as typeof import('@/services/myVerses'),
    ...require('@/services/deviceAccount') as typeof import('@/services/deviceAccount'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const ACCOUNT = 'users/u1/data/myVerses';
const range = (from: number) => ({ surah: 36, from, to: from });
const entry = (from: number, fields: Partial<MyVersesEntry> = {}) => ({ ...range(from), addedAt: from, changedAt: from, ...fields });
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
const listed = (items: Record<string, MyVersesEntry>) => Object.values(items).filter(e => !e.removed).map(e => e.from).sort((a, b) => a - b);

beforeEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    mockStore.clear();
});

describe('my verses and the account', () => {
    it('does nothing signed out', async () => {
        const { startMyVersesSync, addMyVerses, fs } = load();
        const stop = startMyVersesSync(null);
        await addMyVerses(range(1));
        await settle();
        expect(fs.writes).toEqual([]);
        stop();
    });

    it('joins what was made signed out with what the account holds', async () => {
        const { startMyVersesSync, addMyVerses, getMyVersesState, fs } = load();
        fs.seed(ACCOUNT, { items: { '36_2_2': entry(2) } });
        await addMyVerses(range(1));
        startMyVersesSync('u1');
        await settle();
        expect(listed(fs.read(ACCOUNT).items)).toEqual([1, 2]);
        expect(listed(await getMyVersesState())).toEqual([1, 2]);
    });

    it('sends nothing before the server copy has been seen', async () => {
        const { startMyVersesSync, addMyVerses, fs } = load();
        fs.seed(ACCOUNT, { items: { '36_2_2': entry(2) } });
        fs.control.offline = true;
        startMyVersesSync('u1');
        await addMyVerses(range(1));
        await settle();
        expect(fs.writes).toEqual([]);
        fs.control.offline = false;
        fs.emit(ACCOUNT);
        await settle();
        expect(listed(fs.read(ACCOUNT).items)).toEqual([1, 2]);
    });

    it('takes changes from another device, removals too, without sending them back', async () => {
        const { startMyVersesSync, addMyVerses, getMyVersesState, fs } = load();
        startMyVersesSync('u1');
        await settle();
        await addMyVerses(range(1));
        await settle();
        const sent = fs.writes.length;
        const items = fs.read(ACCOUNT).items;
        fs.seed(ACCOUNT, { items: { '36_1_1': { ...items['36_1_1'], removed: true, changedAt: Date.now() + 1000 }, '36_3_3': entry(3) } });
        await settle();
        expect(listed(await getMyVersesState())).toEqual([3]);
        expect(fs.writes).toHaveLength(sent);
    });

    it('sends again what a failed write left behind, and until then does not count as sent', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const { startMyVersesSync, addMyVerses, flushBeforeSignOut, fs } = load();
        startMyVersesSync('u1');
        await settle();
        fs.control.fail = op => (op === 'set' ? new Error('unavailable') : undefined);
        await addMyVerses(range(1));
        await settle();
        expect(await flushBeforeSignOut()).toBe(false);
        expect(logged).toHaveBeenCalled();
        fs.control.fail = () => undefined;
        expect(await flushBeforeSignOut()).toBe(true);
        expect(listed(fs.read(ACCOUNT).items)).toEqual([1]);
    });

    it('does not count as sent while the account has not been read', async () => {
        const { startMyVersesSync, addMyVerses, flushBeforeSignOut, fs } = load();
        fs.control.offline = true;
        startMyVersesSync('u1');
        await addMyVerses(range(1));
        await settle();
        expect(await flushBeforeSignOut()).toBe(false);
    });

    it('does not bring back an account copy that was deleted', async () => {
        const { startMyVersesSync, addMyVerses, getMyVersesState, fs } = load();
        startMyVersesSync('u1');
        await addMyVerses(range(1));
        await settle();
        fs.seed(ACCOUNT, null);
        await settle();
        await addMyVerses(range(2));
        await settle();
        expect(fs.docs.has(ACCOUNT)).toBe(false);
        expect(listed(await getMyVersesState())).toEqual([1, 2]);
    });

    it('stops sending once stopped', async () => {
        const { startMyVersesSync, addMyVerses, flushBeforeSignOut, fs } = load();
        const stop = startMyVersesSync('u1');
        await settle();
        stop();
        const sent = fs.writes.length;
        await addMyVerses(range(1));
        await settle();
        fs.seed(ACCOUNT, { items: {} });
        await settle();
        expect(await flushBeforeSignOut()).toBe(true);
        expect(fs.writes).toHaveLength(sent);
    });
});
