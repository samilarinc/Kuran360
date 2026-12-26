export { };

const mockStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('@/services/kazaTracker', () => ({ updateKaza: jest.fn() }));

const load = () => require('@/services/personalHatim') as typeof import('@/services/personalHatim');
/** As after closing and opening the app: the storage stays, memory does not */
const restart = () => { jest.resetModules(); return load(); };

beforeEach(() => {
    jest.resetModules();
    mockStore.clear();
});

describe('personal hatims on the device', () => {
    it('are still there after a restart, and a new one joins them', async () => {
        const first = load();
        const old = await first.createPersonalHatim('  Old  ', new Date(2027, 2, 4), new Date(2026, 11, 1));
        await first.setPersonalHatimRead(old.id, 40);
        const gone = await first.createPersonalHatim('Gone', undefined, new Date(2026, 11, 2));
        await first.deletePersonalHatim(gone.id);

        const second = restart();
        await second.createPersonalHatim('New', undefined, new Date(2026, 11, 3));
        const { hatims, deleted } = await restart().getPersonalHatimsState();
        expect(hatims.map(h => [h.title, h.read])).toEqual([['New', 0], ['Old', 40]]);
        expect(hatims[1].deadline).toBe('2027-03-04');
        expect(Object.keys(deleted)).toEqual([gone.id]);
    });

    it('remember a deletion for a hatim that has not arrived yet', async () => {
        const store = load();
        await store.deletePersonalHatim('elsewhere');
        await store.mergeRemotePersonalHatims({
            hatims: [{ id: 'elsewhere', title: 'X', startedAt: '2026-12-01', read: 3, createdAt: 1 }], deleted: {},
        });
        expect(await restart().getPersonalHatims()).toEqual([]);
    });

    it('do not tell the sync when nothing changes', async () => {
        const store = load();
        const hatim = await store.createPersonalHatim('Same');
        const written = jest.fn();
        store.onPersonalHatimsWrite(written);
        await store.setPersonalHatimRead(hatim.id, 0);
        await store.setPersonalHatimRead('unknown', 10);
        await store.markPersonalHatimPage('unknown', 1);
        await store.mergeRemotePersonalHatims(await store.getPersonalHatimsState());
        expect(written).not.toHaveBeenCalled();
    });

    it('start empty from an unreadable store', async () => {
        mockStore.set('personalHatims.v1', '{broken');
        expect(await load().getPersonalHatims()).toEqual([]);
    });
});
