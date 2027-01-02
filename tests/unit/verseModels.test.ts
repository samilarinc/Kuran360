export { };

let mockOS = 'android';
/** Files on the phone */
const mockFiles = new Set<string>();
const mockStorage = new Map<string, string>();
let mockStorageError: Error | null = null;
/** What the next phone download ends with: a status, a failure, or nothing once cancelled */
let mockDownload: (url: string, progress: (bytes: number) => void) => Promise<{ status: number } | undefined>;
const mockCancel = jest.fn(async () => { });
const mockRequested = jest.fn();

jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockStorageError) throw mockStorageError;
        return mockStorage.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockStorageError) throw mockStorageError;
        mockStorage.set(key, value);
    },
}));
let mockSpeech: object | null = null;
jest.mock('../../modules/quran-speech', () => ({ get QuranSpeech() { return mockSpeech; } }));
jest.mock('expo-file-system/legacy', () => ({
    readAsStringAsync: async (path: string) => JSON.stringify([path]),
    documentDirectory: 'file:///my%20docs/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    makeDirectoryAsync: async () => { },
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.delete(from); mockFiles.add(to); },
    deleteAsync: async (path: string) => { mockFiles.delete(path); },
    createDownloadResumable: (url: string, to: string, _options: object, onData: (data: { totalBytesWritten: number }) => void) => ({
        cancelAsync: mockCancel,
        downloadAsync: () => {
            mockRequested(url);
            mockFiles.add(to);
            return mockDownload(url, bytes => onData({ totalBytesWritten: bytes }));
        },
    }),
}));

const g = globalThis as any;
const realFetch = global.fetch;
const FILES = ['https://huggingface.co/a/repo/resolve/main/one.onnx', 'https://huggingface.co/a/repo/resolve/main/two.onnx'];
let cache: Map<string, Response>;
let fetchMock: jest.Mock;

const load = () => require('@/services/verseModels') as typeof import('@/services/verseModels');
const saved = () => [...mockFiles].map(path => path.split('/').pop()).sort();

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'android';
    mockFiles.clear();
    mockStorage.clear();
    mockStorageError = null;
    mockSpeech = null;
    mockDownload = async (_url, progress) => {
        progress(5e5);
        return { status: 200 };
    };
    cache = new Map();
    g.caches = {
        open: async () => ({
            match: async (url: string) => cache.get(url),
            put: async (url: string, response: Response) => { cache.set(url, response); },
            delete: async (request: string | { url: string }) => cache.delete(typeof request === 'string' ? request : request.url),
            keys: async () => [...cache.keys()].map(url => ({ url })),
        }),
        has: async () => true,
    };
    fetchMock = jest.fn(async () => new Response('x'.repeat(500)));
    global.fetch = fetchMock;
});
afterAll(() => {
    global.fetch = realFetch;
    delete g.caches;
});

describe('files on the phone', () => {
    it('are kept by repository, and the folder is a plain path', () => {
        const { getLocalPath, getModelDir } = load();
        expect(getLocalPath(FILES[0])).toBe('file:///my%20docs/speech-models/a/repo/one.onnx');
        expect(getLocalPath('https://kuran360.com/embeddings/x.bin')).toBe('file:///my%20docs/speech-models/kuran360.com/embeddings/x.bin');
        expect(getModelDir({ files: FILES })).toBe('/my docs/speech-models/a/repo');
    });

    it('downloads what is missing and reports progress up to done', async () => {
        const { areFilesCached, downloadFiles } = load();
        const onProgress = jest.fn();
        expect(await areFilesCached(FILES)).toBe(false);
        await downloadFiles(FILES, 2, onProgress);
        expect(onProgress.mock.calls.flat()).toEqual([0.25, 0.5, 1]);
        expect(await areFilesCached(FILES)).toBe(true);
        expect(saved()).toEqual(['one.onnx', 'two.onnx']);
        await downloadFiles(FILES, 2, onProgress);
        expect(mockRequested).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['a server error', async () => ({ status: 503 }), 'HTTP 503'],
        ['a lost connection', async () => { throw new Error('offline'); }, 'offline'],
    ])('leaves no half file after %s, and can be tried again', async (_name, broken, message) => {
        const { areFilesCached, downloadFiles } = load();
        const good = mockDownload;
        mockDownload = broken;
        await expect(downloadFiles(FILES, 2, () => { })).rejects.toThrow(message);
        expect(saved()).toEqual([]);
        mockDownload = good;
        await downloadFiles(FILES, 2, () => { });
        expect(await areFilesCached(FILES)).toBe(true);
    });

    it('stops when cancelled, without counting the file as saved', async () => {
        const { downloadFiles } = load();
        const controller = new AbortController();
        mockDownload = async () => {
            controller.abort();
            return undefined;
        };
        await expect(downloadFiles(FILES, 2, () => { }, controller.signal)).rejects.toThrow('Aborted');
        expect(mockCancel).toHaveBeenCalled();
        expect(mockRequested).toHaveBeenCalledTimes(1);
        expect(saved()).toEqual([]);
    });

    it('offers the small model only where it can run, with how the verses sound for offline use', async () => {
        expect(load().VERSE_MODELS.map(({ id }) => id)).toEqual(['fastconformer']);
        jest.resetModules();
        mockSpeech = { loadSoundModel: () => { } };
        const { getVerseModel, readSounds, VERSE_SOUNDS_PATH } = load();
        expect(getVerseModel('quranlab').files.map(url => url.split('/').pop()))
            .toEqual(['zipformer_p_arabic_v3.1.int8.onnx', 'tokens.txt', 'verses.json', 'surahs.json']);
        expect(await readSounds(VERSE_SOUNDS_PATH)).toEqual(['file:///my%20docs/speech-models/kuran360.com/phonemes/verses.json']);
    });

    it('keeps the small model for testers, and for who still has it on the device', async () => {
        mockSpeech = { loadSoundModel: () => { } };
        const { offeredModels } = load();
        const ids = (...args: Parameters<typeof offeredModels>) => offeredModels(...args).map(({ id }) => id);
        expect(ids(false, new Set())).toEqual(['fastconformer']);
        expect(ids(true, new Set())).toEqual(['fastconformer', 'quranlab']);
        expect(ids(false, new Set(['quranlab']))).toEqual(['fastconformer', 'quranlab']);
    });

    it('are removed with the model', async () => {
        const { VERSE_MODELS, deleteModel, downloadModel, getDownloadedModels } = load();
        await downloadModel(VERSE_MODELS[0], () => { });
        expect([...await getDownloadedModels()]).toEqual(['fastconformer']);
        await deleteModel(VERSE_MODELS[0]);
        expect(saved()).toEqual([]);
        expect((await getDownloadedModels()).size).toBe(0);
    });
});

describe('files in the browser', () => {
    beforeEach(() => { mockOS = 'web'; });

    it('offers the small model, and reads how the verses sound from the site', async () => {
        const { offeredModels, readSounds } = load();
        expect(offeredModels(false, new Set())[1].files).toHaveLength(2);
        fetchMock.mockResolvedValueOnce(new Response('[1]'));
        expect(await readSounds('/phonemes/93.json')).toEqual([1]);
        expect(fetchMock).toHaveBeenCalledWith('/phonemes/93.json');
        fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
        await expect(readSounds('/phonemes/93.json')).rejects.toThrow('HTTP 404');
    });

    it('downloads only what is missing and keeps it in the cache', async () => {
        const { areFilesCached, downloadFiles } = load();
        cache.set(FILES[0], new Response('old'));
        const onProgress = jest.fn();
        await downloadFiles(FILES, 0.001, onProgress);
        expect(fetchMock.mock.calls.map(call => call[0])).toEqual([FILES[1]]);
        expect(onProgress.mock.calls.flat()).toEqual([0.5, 1]);
        expect(await cache.get(FILES[1])!.text()).toBe('x'.repeat(500));
        expect(await areFilesCached(FILES)).toBe(true);
    });

    it('saves nothing after a server error', async () => {
        const { areFilesCached, downloadFiles } = load();
        fetchMock.mockResolvedValueOnce(new Response('gone', { status: 404 }));
        await expect(downloadFiles(FILES, 1, () => { })).rejects.toThrow('HTTP 404');
        expect(cache.size).toBe(0);
        expect(await areFilesCached(FILES)).toBe(false);
    });

    it('counts as not downloaded without storage or when it is refused', async () => {
        const { areFilesCached } = load();
        g.caches.open = async () => { throw new Error('private window'); };
        expect(await areFilesCached(FILES)).toBe(false);
        delete g.caches;
        expect(await areFilesCached(FILES)).toBe(false);
    });

    it('frees the old Whisper files and leaves the rest', async () => {
        const old = 'https://huggingface.co/YunusZJ/whisper-base-ar-quran-ONNX/resolve/main/config.json';
        [old, FILES[0]].forEach(url => cache.set(url, new Response('x')));
        await load().deleteWhisperFiles();
        expect([...cache.keys()]).toEqual([FILES[0]]);
        delete g.caches;
        await expect(load().deleteWhisperFiles()).resolves.toBeUndefined();
    });
});

describe('the chosen model', () => {
    it('is remembered', async () => {
        const { getSelectedModelId, setSelectedModelId } = load();
        expect(await getSelectedModelId()).toBeNull();
        await setSelectedModelId('fastconformer');
        expect(await getSelectedModelId()).toBe('fastconformer');
    });

    it('is forgotten when that model is no longer offered', async () => {
        const { getSelectedModelId, setSelectedModelId } = load();
        await setSelectedModelId('whisper-cpu' as any);
        expect(await getSelectedModelId()).toBeNull();
    });

    it('does not fail when storage does', async () => {
        const { getSelectedModelId, setSelectedModelId } = load();
        mockStorageError = new Error('full');
        await expect(setSelectedModelId('fastconformer')).resolves.toBeUndefined();
        expect(await getSelectedModelId()).toBeNull();
    });
});
