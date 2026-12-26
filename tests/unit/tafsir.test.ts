let mockOS = 'web';
const mockFiles = new Map<string, string>();
/** What the phone's download does: writes `body` to the target and answers with `status` */
let mockServer: { status: number; body: string; cancelled?: boolean } = { status: 200, body: '' };
let mockDuringDownload: () => void = () => { };
const mockCancel = jest.fn(async () => { mockServer.cancelled = true; });

export { };

jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///docs/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    readAsStringAsync: async (path: string) => mockFiles.get(path),
    makeDirectoryAsync: async () => { },
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
    deleteAsync: async (path: string) => { mockFiles.delete(path); },
    createDownloadResumable: (_url: string, to: string, _options: object, onData: (data: { totalBytesWritten: number }) => void) => ({
        cancelAsync: () => mockCancel(),
        downloadAsync: async () => {
            mockFiles.set(to, mockServer.body);
            onData({ totalBytesWritten: 500_000 });
            mockDuringDownload();
            return mockServer.cancelled ? undefined : { status: mockServer.status };
        },
    }),
}));

const BLOCKS = [{ from: 1, to: 3, text: 'açıklama' }];
const WHOLE = JSON.stringify({ surahs: { 2: BLOCKS } });
const EDITION = 'muhtasar-tr';
const FILE = `file:///docs/tafsir/${EDITION}.json`;
const g = globalThis as any;
/** Cache Storage of the browser */
const cached = new Map<string, Response>();
let fetchMock: jest.SpyInstance;

const load = () => require('@/services/tafsir') as typeof import('@/services/tafsir');
const answer = (body: string, status = 200) => fetchMock.mockImplementation(async () => new Response(body, { status }));

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'web';
    mockFiles.clear();
    mockServer = { status: 200, body: WHOLE };
    mockDuringDownload = () => { };
    cached.clear();
    g.caches = {
        open: async () => ({
            match: async (url: string) => cached.get(url)?.clone(),
            put: async (url: string, response: Response) => { cached.set(url, response); },
            delete: async (url: string) => cached.delete(url),
        }),
    };
    fetchMock = jest.spyOn(globalThis, 'fetch');
});
afterEach(() => {
    jest.restoreAllMocks();
    delete g.caches;
});

it('an unknown source in the settings becomes the default one', () => {
    const { getTafsirSource, DEFAULT_TAFSIR_SOURCE } = load();
    expect(getTafsirSource('saadi').id).toBe('saadi');
    expect(getTafsirSource('celaleyn').id).toBe(DEFAULT_TAFSIR_SOURCE);
});

describe('reading', () => {
    it('fetches a surah once and keeps it', async () => {
        answer(JSON.stringify(BLOCKS));
        const tafsir = load();
        expect(await tafsir.getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(await tafsir.getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(fetchMock.mock.calls).toEqual([[`/tafsir-data/${EDITION}/2.json`]]);
    });

    it('fails on a server error and tries again the next time', async () => {
        answer('', 503);
        const tafsir = load();
        await expect(tafsir.getSurahTafsir(EDITION, 2)).rejects.toThrow('HTTP 503');
        answer(JSON.stringify(BLOCKS));
        expect(await tafsir.getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
    });

    it('reads a downloaded edition from the phone without the network', async () => {
        mockOS = 'android';
        mockFiles.set(FILE, WHOLE);
        expect(await load().getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('goes to the server when the saved file is broken', async () => {
        mockOS = 'android';
        mockFiles.set(FILE, '{broken');
        answer(JSON.stringify(BLOCKS));
        expect(await load().getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(fetchMock).toHaveBeenCalledWith(`https://kuran360.com/tafsir-data/${EDITION}/2.json`);
    });

    it('works in a browser without Cache Storage', async () => {
        delete g.caches;
        answer(JSON.stringify(BLOCKS));
        const tafsir = load();
        expect(await tafsir.getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(false);
        await tafsir.deleteEdition(EDITION);
    });
});

describe('downloading in the browser', () => {
    it('saves the edition, reads from it and can delete it', async () => {
        answer(WHOLE);
        const tafsir = load();
        const progress = jest.fn();
        await tafsir.downloadEdition(EDITION, WHOLE.length * 2 / 1e6, progress);
        expect(progress.mock.calls.map(([fraction]) => fraction)).toEqual([expect.any(Number), 1]);
        expect(progress.mock.calls[0][0]).toBeGreaterThan(0.4);
        expect(progress.mock.calls[0][0]).toBeLessThan(0.6);
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(true);
        fetchMock.mockClear();
        expect(await tafsir.getSurahTafsir(EDITION, 2)).toEqual(BLOCKS);
        expect(fetchMock).not.toHaveBeenCalled();

        await tafsir.deleteEdition(EDITION);
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(false);
        answer(JSON.stringify(BLOCKS));
        await tafsir.getSurahTafsir(EDITION, 2);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('saves nothing on a server error', async () => {
        answer('', 404);
        const tafsir = load();
        await expect(tafsir.downloadEdition(EDITION, 1, () => { })).rejects.toThrow('HTTP 404');
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(false);
    });
});

describe('downloading on the phone', () => {
    beforeEach(() => { mockOS = 'android'; });

    it('saves the edition under its own name and can delete it', async () => {
        const tafsir = load();
        const progress = jest.fn();
        await tafsir.downloadEdition(EDITION, 2, progress);
        expect(progress.mock.calls.map(([fraction]) => fraction)).toEqual([0.25, 1]);
        expect([...mockFiles.keys()]).toEqual([FILE]);
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(true);
        await tafsir.deleteEdition(EDITION);
        expect(await tafsir.isEditionDownloaded(EDITION)).toBe(false);
    });

    it('leaves nothing behind when the server fails', async () => {
        mockServer.status = 500;
        await expect(load().downloadEdition(EDITION, 2, () => { })).rejects.toThrow('HTTP 500');
        expect(mockFiles.size).toBe(0);
    });

    it('can be cancelled, and a cancelled download does not count as saved', async () => {
        const controller = new AbortController();
        mockDuringDownload = () => controller.abort();
        const tafsir = load();
        await expect(tafsir.downloadEdition(EDITION, 2, () => { }, controller.signal)).rejects.toThrow('Aborted');
        expect(mockCancel).toHaveBeenCalledTimes(1);
        expect(mockFiles.size).toBe(0);
    });
});
