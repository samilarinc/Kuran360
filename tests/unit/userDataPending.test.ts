import type { Bookmark, DuaItem } from '@/types';

const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;
let mockSetError: Error | null = null;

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
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/userDataPending') as typeof import('@/services/userDataPending'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const ACCOUNT = 'users/u1/data/userData';
const bookmark = (verseNumber: number): Bookmark => ({ surahNumber: 2, verseNumber, createdAt: verseNumber } as Bookmark);
const dua = (id: string): DuaItem => ({ id, person: 'P', topic: 'T', isChecked: false, isPersonal: true, createdAt: 1 } as DuaItem);
const clean = (data: Record<string, unknown>) => ({ bookmarks: (data.bookmarks ?? []) as Bookmark[], duaList: (data.duaList ?? []) as DuaItem[] });
const verses = (list: Bookmark[]) => list.map(b => b.verseNumber).sort((a, b) => a - b);

beforeEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    mockStore.clear();
    mockReadError = null;
    mockSetError = null;
});

describe('changes waiting for the account', () => {
    it('stay while offline, and are then added to what another device wrote meanwhile', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, loadUserDataCopy, fs } = load();
        fs.seed(ACCOUNT, { bookmarks: [bookmark(1)], duaList: [] });
        fs.control.offline = true;
        await queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(2) }]);
        await expect(sendPendingOps('u1', clean)).rejects.toThrow('offline');
        expect(await loadPendingOps('u1')).toHaveLength(1);

        fs.control.offline = false;
        fs.seed(ACCOUNT, { bookmarks: [bookmark(1), bookmark(3)], duaList: [dua('other')] });
        const sent = await sendPendingOps('u1', clean);
        expect(verses(fs.read(ACCOUNT).bookmarks)).toEqual([1, 2, 3]);
        expect(fs.read(ACCOUNT).duaList).toEqual([dua('other')]);
        expect(sent!.pending).toEqual([]);
        expect(await loadPendingOps('u1')).toEqual([]);
        expect(verses((await loadUserDataCopy('u1'))!.bookmarks)).toEqual([1, 2, 3]);
    });

    it('wait when there is no account document to send them to', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        await queueUserDataChanges('u1', [{ type: 'addDua', dua: dua('a') }]);
        expect(await sendPendingOps('u1', clean)).toBeNull();
        expect(fs.docs.has(ACCOUNT)).toBe(false);
        expect(await loadPendingOps('u1')).toHaveLength(1);
    });

    it('made during a send stay for the next one', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        fs.seed(ACCOUNT, { bookmarks: [], duaList: [] });
        await queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(1) }]);
        let queued: Promise<unknown> | undefined;
        const sent = await sendPendingOps('u1', data => {
            queued = queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(2) }]);
            return clean(data);
        });
        await queued;
        expect(sent!.pending).toHaveLength(1);
        expect(await loadPendingOps('u1')).toHaveLength(1);
        await sendPendingOps('u1', clean);
        expect(verses(fs.read(ACCOUNT).bookmarks)).toEqual([1, 2]);
    });

    it('are all kept when queued at once, and applied once when sent twice at once', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        fs.seed(ACCOUNT, { bookmarks: [], duaList: [] });
        await Promise.all([1, 2, 3].map(n => queueUserDataChanges('u1', [{ type: 'addDua', dua: dua(`d${n}`) }])));
        expect(await loadPendingOps('u1')).toHaveLength(3);
        const [first, second] = await Promise.all([sendPendingOps('u1', clean), sendPendingOps('u1', clean)]);
        expect(first!.lists.duaList).toHaveLength(3);
        expect(second).toBeNull();
        expect(fs.writes.filter(w => w.op === 'update')).toHaveLength(1);
    });

    it('of one account are never sent to another', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        fs.seed('users/u2/data/userData', { bookmarks: [], duaList: [] });
        await queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(1) }]);
        expect(await loadPendingOps('u2')).toEqual([]);
        expect(await sendPendingOps('u2', clean)).toBeNull();
        expect(fs.read('users/u2/data/userData').bookmarks).toEqual([]);
        expect(await loadPendingOps('u1')).toHaveLength(1);
    });

    it('take an accepted dua request once, and drop one already answered elsewhere', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        fs.seed(ACCOUNT, { bookmarks: [bookmark(1)], duaList: [] });
        fs.seed('users/u1/duaRequests/r1', { topic: 'T' });
        const accept = (id: string) => queueUserDataChanges('u1', [{ type: 'addDua', dua: dua(`request-${id}`), requestId: id }]);
        await accept('r1');
        await accept('r1');
        await accept('gone');
        expect(await loadPendingOps('u1')).toHaveLength(2);
        const sent = await sendPendingOps('u1', clean);
        expect(fs.read(ACCOUNT).duaList.map((d: DuaItem) => d.id)).toEqual(['request-r1']);
        expect(fs.docs.has('users/u1/duaRequests/r1')).toBe(false);
        expect(sent!.requestIds.sort()).toEqual(['gone', 'r1']);
        expect(sent!.pending).toEqual([]);
        // The bookmarks were not part of the changes, so they are not rewritten
        expect(fs.read(ACCOUNT).bookmarks).toEqual([bookmark(1)]);
    });

    it('are not saved over, nor taken for sent, when they cannot be read', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps } = load();
        await queueUserDataChanges('u1', [1, 2, 3].map(n => ({ type: 'addBookmark' as const, bookmark: bookmark(n) })));
        mockReadError = new Error('locked');
        await expect(queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(4) }])).rejects.toThrow('locked');
        await expect(sendPendingOps('u1', clean)).rejects.toThrow('locked');
        await expect(loadPendingOps('u1')).rejects.toThrow('locked');
        mockReadError = null;
        await queueUserDataChanges('u1', [{ type: 'addBookmark', bookmark: bookmark(4) }]);
        expect(await loadPendingOps('u1')).toHaveLength(4);
    });

    it('stay when the account refuses the write', async () => {
        const { queueUserDataChanges, sendPendingOps, loadPendingOps, fs } = load();
        fs.seed(ACCOUNT, { bookmarks: [], duaList: [] });
        fs.seed('users/u1/duaRequests/r1', { topic: 'T' });
        fs.control.fail = op => (op === 'update' ? new Error('permission-denied') : undefined);
        await queueUserDataChanges('u1', [{ type: 'addDua', dua: dua('request-r1'), requestId: 'r1' }]);
        await expect(sendPendingOps('u1', clean)).rejects.toThrow('permission-denied');
        expect(await loadPendingOps('u1')).toHaveLength(1);
        expect(fs.docs.has('users/u1/duaRequests/r1')).toBe(true);
    });
});

describe('the device copy of the account', () => {
    it('is read back by its own account only', async () => {
        const { saveUserDataCopy, loadUserDataCopy } = load();
        const lists = { bookmarks: [bookmark(1)], duaList: [dua('a')] };
        await saveUserDataCopy('u1', lists);
        expect(await loadUserDataCopy('u1')).toEqual(lists);
        expect(await loadUserDataCopy('u2')).toBeNull();
    });

    it('that cannot be read or written does not stop the app', async () => {
        const { saveUserDataCopy, loadUserDataCopy, loadPendingOps, USER_DATA_COPY_KEY, USER_DATA_PENDING_KEY } = load();
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        mockStore.set(USER_DATA_COPY_KEY, '{broken');
        mockStore.set(USER_DATA_PENDING_KEY, '{broken');
        expect(await loadUserDataCopy('u1')).toBeNull();
        expect(await loadPendingOps('u1')).toEqual([]);
        mockSetError = new Error('disk full');
        await expect(saveUserDataCopy('u1', { bookmarks: [], duaList: [] })).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalledWith(expect.stringContaining('saving'), mockSetError);
    });

    it('a change that cannot be stored is reported to the caller', async () => {
        const { queueUserDataChanges } = load();
        mockSetError = new Error('disk full');
        await expect(queueUserDataChanges('u1', [{ type: 'deleteDua', duaId: 'a' }])).rejects.toThrow('disk full');
    });
});
