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
jest.mock('expo-file-system/legacy', () => ({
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
    mockDownload = async (_url, progress) => {
        progress(5e5);
        return { status: 200 };
    };
    cache = new Map();
    g.caches = {
        open: async () => ({
            match: async (url: string) => cache.get(url),
            put: async (url: string, response: Response) => { cache.set(url, response); },
            delete: async (url: string) => cache.delete(url),
        }),
    };
    fetchMock = jest.fn(async () => new Response('x'.repeat(500)));
    global.fetch = fetchMock;
});
afterAll(() => {
    global.fetch = realFetch;
    delete g.caches;
});

describe('the models offered', () => {
    it('are FastConformer only, with the old ones listed in the browser to delete', () => {
        const phone = load();
        expect(phone.VERSE_MODELS.map(model => model.id)).toEqual(['fastconformer']);
        expect(phone.RETIRED_MODELS).toEqual([]);
        expect(phone.getVerseModel('whisper-cpu').id).toBe(phone.DEFAULT_MODEL_ID);
        jest.resetModules();
        mockOS = 'web';
        expect(load().RETIRED_MODELS.length).toBeGreaterThan(0);
    });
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

    it('keeps the files another old model still needs', async () => {
        const { RETIRED_MODELS, deleteModel, getDownloadedModels } = load();
        const [first, second] = [RETIRED_MODELS[0], RETIRED_MODELS.at(-1)!];
        [...first.files, ...second.files].forEach(url => cache.set(url, new Response('x')));
        await deleteModel(first);
        expect([...await getDownloadedModels()]).toEqual([second.id]);
        await deleteModel(second);
        expect(cache.size).toBe(0);
    });

    it('lists and deletes an old model', async () => {
        const { RETIRED_MODELS, deleteModel, getDownloadedModels } = load();
        const [old] = RETIRED_MODELS;
        old.files.forEach(url => cache.set(url, new Response('x')));
        expect([...await getDownloadedModels()]).toEqual([old.id]);
        await deleteModel(old);
        expect(cache.size).toBe(0);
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
        await setSelectedModelId('whisper-cpu');
        expect(await getSelectedModelId()).toBeNull();
    });

    it('does not fail when storage does', async () => {
        const { getSelectedModelId, setSelectedModelId } = load();
        mockStorageError = new Error('full');
        await expect(setSelectedModelId('fastconformer')).resolves.toBeUndefined();
        expect(await getSelectedModelId()).toBeNull();
    });
});
