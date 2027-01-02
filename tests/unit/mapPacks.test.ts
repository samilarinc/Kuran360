import type { MapPack } from '@/services/mapPacks';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
    __esModule: true,
    default: { getItem: async (key: string) => mockStore.get(key) ?? null, setItem: async (key: string, value: string) => { mockStore.set(key, value); } },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

/** Files on the "phone": name -> sha256 */
const mockFiles = new Map<string, string>();
/** What the "site" sends for a file, by its kind */
let mockSent: Record<string, string> = {};
let mockFree: number | null = null, mockBroken: Error | null = null;
jest.mock('@/services/mapPackFiles', () => ({
    freeBytes: async () => mockFree,
    saveFile: async (name: string, url: string, onBytes: (n: number) => void, signal?: AbortSignal) => {
        if (signal?.aborted) throw new Error('Aborted');
        expect(url).toMatch(/^https:\/\/kuran360\.com\/map-packs\/mecca\.\w+\?v=\w+$/);
        if (mockBroken && name.endsWith('places')) throw mockBroken;
        onBytes(100);
        const hash = mockSent[name.split('.').pop()!];
        mockFiles.set(name, hash);
        return hash;
    },
    hasFiles: async (names: string[]) => names.every(name => mockFiles.has(name)),
    deleteFiles: async (names: string[]) => names.forEach(name => mockFiles.delete(name)),
    readPiece: async (name: string, offset: number, length: number) => `${name}:${offset}:${length}`,
}));

const pack = (version: string, built = '2027-01-02'): MapPack => ({
    id: 'mecca', format: 1, version, built, areas: [],
    files: { pmtiles: { bytes: 100, sha256: `p${version}` }, graph: { bytes: 100, sha256: `g${version}` }, places: { bytes: 200, sha256: `l${version}` } },
});
const offer = (next: MapPack) => {
    mockSent = Object.fromEntries(Object.entries(next.files).map(([kind, file]) => [kind, file.sha256]));
    (globalThis as any).fetch = async () => ({ ok: true, json: async () => next });
};
const names = () => [...mockFiles.keys()].sort();
const load = () => {
    jest.resetModules();
    return require('@/services/mapPacks') as typeof import('@/services/mapPacks');
};

beforeEach(() => {
    mockStore.clear();
    mockFiles.clear();
    mockFree = mockBroken = null;
});

test('downloads a map, remembers it, and hands out its pieces', async () => {
    offer(pack('1'));
    const steps: number[] = [];
    await load().installMap('mecca', fraction => steps.push(fraction));
    expect(steps).toEqual([0.25, 0.5, 0.75]);
    expect(names()).toEqual(['mecca-1.graph', 'mecca-1.places', 'mecca-1.pmtiles']);
    // After a restart
    const maps = load();
    expect((await maps.loadInstalledMaps()).mecca?.version).toBe('1');
    expect(await maps.readMapPiece('mecca', 5, 10)).toBe('mecca-1.pmtiles:5:10');
});

test('a newer map replaces the old one only when it is complete', async () => {
    offer(pack('1'));
    const maps = load();
    await maps.installMap('mecca', () => { });
    offer(pack('2', '2027-02-01'));
    mockSent.graph = 'broken';
    await expect(maps.installMap('mecca', () => { })).rejects.toThrow('checksum');
    expect(names()).toEqual(['mecca-1.graph', 'mecca-1.places', 'mecca-1.pmtiles']);
    expect(await maps.readMapPiece('mecca', 0, 1)).toContain('mecca-1');

    offer(pack('2', '2027-02-01'));
    await maps.installMap('mecca', () => { });
    expect(names()).toEqual(['mecca-2.graph', 'mecca-2.places', 'mecca-2.pmtiles']);
});

test('a cancelled download leaves nothing behind', async () => {
    offer(pack('1'));
    const cancel = new AbortController();
    const maps = load();
    await expect(maps.installMap('mecca', () => cancel.abort(), cancel.signal)).rejects.toThrow('Aborted');
    expect(names()).toEqual([]);
    expect(await maps.loadInstalledMaps()).toEqual({});
});

test('knows a newer map, not an older or the same one', () => {
    const { hasMapUpdate } = load();
    const state = (theirs: MapPack) => ({ installed: { mecca: pack('1') }, offered: { mecca: theirs } });
    expect(hasMapUpdate(state(pack('2', '2027-02-01')), 'mecca')).toBe(true);
    expect(hasMapUpdate(state(pack('0', '2026-12-01')), 'mecca')).toBe(false);
    expect(hasMapUpdate(state(pack('1')), 'mecca')).toBe(false);
    expect(hasMapUpdate({ installed: {}, offered: { mecca: pack('2') } }, 'mecca')).toBe(false);
});

test('deletes a map, and forgets one whose files are gone', async () => {
    offer(pack('1'));
    const maps = load();
    await maps.installMap('mecca', () => { });
    await maps.deleteMap('mecca');
    expect(names()).toEqual([]);
    await expect(maps.readMapPiece('mecca', 0, 1)).rejects.toThrow('not downloaded');

    await maps.installMap('mecca', () => { });
    mockFiles.delete('mecca-1.graph');
    expect(await load().loadInstalledMaps()).toEqual({});
});

test('says when the device is full, before the download or during it', async () => {
    offer(pack('1'));
    const maps = load();
    mockFree = 300;
    await expect(maps.installMap('mecca', () => { })).rejects.toThrow(maps.STORAGE_FULL);
    mockFree = 1e9;
    const messages = ['write failed: ENOSPC (No space left on device)', "You can't save the file because there isn't enough space."];
    for (const error of [...messages.map(message => new Error(message)), Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' })]) {
        mockBroken = error;
        await expect(maps.installMap('mecca', () => { })).rejects.toThrow(maps.STORAGE_FULL);
        expect(names()).toEqual([]);
    }
    mockBroken = new Error('HTTP 503');
    await expect(maps.installMap('mecca', () => { })).rejects.toThrow('HTTP 503');
});
