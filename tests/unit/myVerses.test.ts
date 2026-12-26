export { };

const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;
let mockSetError: Error | null = null;

jest.mock('@/data/myVersesPresets', () => ({ withoutReadyPassages: (list: unknown[]) => list }));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockReadError) throw mockReadError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockSetError) throw mockSetError;
        mockStore.set(key, value);
    },
}));

const load = () => require('@/services/myVerses') as typeof import('@/services/myVerses');
/** As after closing and opening the app: the storage stays, memory does not */
const restart = () => { jest.resetModules(); return load(); };

const range = (from: number) => ({ surah: 36, from, to: from + 1 });
const names = async (verses: ReturnType<typeof load>) =>
    Object.values(await verses.getMyVersesState()).filter(e => !e.removed).map(e => e.name).sort();

beforeEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    mockStore.clear();
    mockReadError = null;
    mockSetError = null;
});

describe('my verses on the device', () => {
    it('are still there after a restart, renames and removals included', async () => {
        const first = load();
        await first.addMyVerses(range(1), 'bir');
        await first.addMyVerses(range(3), 'iki');
        await first.renameMyVerses(range(1), 'yeni');
        await first.removeMyVerses(range(3));
        const second = restart();
        expect(await names(second)).toEqual(['yeni']);
        expect((await second.getMyVersesState())['36_3_4'].removed).toBe(true);
    });

    it('an addition made first thing does not replace the stored list', async () => {
        await load().addMyVerses(range(1), 'eski');
        const next = restart();
        await next.addMyVerses(range(3), 'yeni');
        expect(await names(restart())).toEqual(['eski', 'yeni']);
    });

    it('are not saved over when they cannot be read, and are read again afterwards', async () => {
        await load().addMyVerses(range(1), 'eski');
        const next = restart();
        mockReadError = new Error('locked');
        await expect(next.addMyVerses(range(3), 'yeni')).rejects.toThrow('locked');
        await expect(next.getMyVersesState()).rejects.toThrow('locked');
        mockReadError = null;
        await next.addMyVerses(range(3), 'yeni');
        expect(await names(restart())).toEqual(['eski', 'yeni']);
    });

    it('tell the sync about changes made here, not about no-ops or the account copy', async () => {
        const verses = load();
        const written = jest.fn();
        verses.onMyVersesWrite(written);
        await verses.addMyVerses(range(1));
        await verses.addMyVerses(range(1));
        await verses.removeMyVerses(range(5));
        expect(written).toHaveBeenCalledTimes(1);
        await verses.mergeRemoteMyVerses({ '36_5_6': { ...range(5), name: 'uzak', addedAt: 1, changedAt: 1 } });
        expect(written).toHaveBeenCalledTimes(1);
        expect(await names(restart())).toEqual(['uzak', undefined]);
    });

    it('start empty from an unreadable store', async () => {
        mockStore.set('myVerses.v1', '{broken');
        expect(await load().getMyVersesState()).toEqual({});
    });

    it('stay in memory when saving fails', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const verses = load();
        mockSetError = new Error('disk full');
        await verses.addMyVerses(range(1), 'bir');
        expect(await names(verses)).toEqual(['bir']);
        await Promise.resolve();
        expect(logged).toHaveBeenCalled();
    });
});
