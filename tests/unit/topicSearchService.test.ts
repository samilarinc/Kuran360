export { };

const DIYANET = 'Diyanet İşleri Meali (Yeni)';

let mockOS = 'web';
let mockDataListener: () => void = () => { };
let mockHasSpeech = true;
const mockSpeech = {
    loadEmbedder: jest.fn(async (_dir: string) => { }),
    unloadEmbedder: jest.fn(async () => { }),
    embed: jest.fn(async (_text: string) => [1, 0]),
};
const mockDeleteFiles = jest.fn(async (_files: string[]) => { });
/** Forty verses in two surahs; only the last one speaks of the sea */
const mockVerses = (surah: number) => Array.from({ length: 20 }, (_, i) => ({
    number: i + 1,
    translation: 'dolgu',
    allTranslations: surah === 2 && i === 19 ? { [DIYANET]: 'deniz' } : undefined,
}));
const mockLoadSurah = jest.fn(async (number: number) => ({ verses: mockVerses(number) }));
/** Verse 0 is the closest to the query [1, 0] in meaning */
const mockMeta = { dim: 2, count: 40, scale: 0.01 };
const mockVectors = () => {
    const vectors = new Int8Array(80);
    vectors[0] = 90;
    return vectors;
};

jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('expo-file-system', () => ({
    File: class {
        async text() { return JSON.stringify(mockMeta); }
        // A view into a larger buffer, as native reads may give
        async bytes() { return new Uint8Array([7, 7, ...new Uint8Array(mockVectors().buffer), 7]).subarray(2, 82); }
    },
}));
jest.mock('@/data/quranData', () => ({
    // Out of order: the vectors are in Qur'an order
    quranData: { surahs: [{ number: 2 }, { number: 1 }] },
    loadSurah: (number: number) => mockLoadSurah(number),
    onQuranDataChanged: (listener: () => void) => { mockDataListener = listener; },
}));
jest.mock('@/data/topicTags', () => ({
    loadTopicTags: async () => ({ 1: Array(20).fill('dağ'), 2: ['gemi yolculuğu', ...Array(19).fill('dağ')] }),
}));
jest.mock('@/services/verseModels', () => ({
    areFilesCached: async () => true,
    deleteFiles: (files: string[]) => mockDeleteFiles(files),
    downloadFiles: jest.fn(),
    getLocalPath: (url: string) => `local/${url}`,
    getModelDir: () => 'topic-dir',
}));
jest.mock('../../modules/quran-speech', () => ({ get QuranSpeech() { return mockHasSpeech ? mockSpeech : null; } }));

const g = globalThis as any;
const realFetch = global.fetch;
let worker: any;
let fetchMock: jest.Mock;

const load = () => require('@/services/topicSearch') as typeof import('@/services/topicSearch');
const tick = () => new Promise(resolve => { setImmediate(resolve); });
const send = (data: object) => worker.onmessage({ data });
const loadWeb = async () => {
    const service = load();
    const loading = service.embeddingModel.load();
    send({ type: 'ready' });
    await loading;
    return service;
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'web';
    mockHasSpeech = true;
    g.Worker = jest.fn(() => {
        worker = { postMessage: jest.fn(), terminate: jest.fn() };
        return worker;
    });
    fetchMock = jest.fn(async (url: string) => new Response(url.endsWith('.json') ? JSON.stringify(mockMeta) : mockVectors()));
    global.fetch = fetchMock;
});
afterAll(() => {
    global.fetch = realFetch;
    delete g.Worker;
});

describe('the model in the browser', () => {
    it('starts one worker and answers each question with its own vector', async () => {
        const { embeddingModel } = await loadWeb();
        await embeddingModel.load();
        expect(g.Worker).toHaveBeenCalledTimes(1);
        const first = embeddingModel.embed('a');
        const second = embeddingModel.embed('b');
        await tick();
        const [one, two] = worker.postMessage.mock.calls.slice(1).map((call: any) => call[0]);
        send({ type: 'result', id: two.id, vector: new Float32Array([2]) });
        send({ type: 'error', id: one.id, message: 'bad input' });
        await expect(first).rejects.toThrow('bad input');
        expect(await second).toEqual(new Float32Array([2]));
        expect(embeddingModel.ready).toBe(true);
    });

    it('needs loading first', async () => {
        await expect(load().embeddingModel.embed('a')).rejects.toThrow('Model not loaded');
    });

    it.each([
        ['an error message', () => send({ type: 'error', message: 'no memory' })],
        ['a crash', () => worker.onerror({ message: 'no memory' })],
    ])('can be loaded again after %s', async (_name, breakIt) => {
        const { embeddingModel } = load();
        const loading = embeddingModel.load();
        const broken = worker;
        breakIt();
        await expect(loading).rejects.toThrow('no memory');
        expect(broken.terminate).toHaveBeenCalled();
        const again = embeddingModel.load();
        expect(worker).not.toBe(broken);
        send({ type: 'ready' });
        await again;
        expect(embeddingModel.ready).toBe(true);
    });

    it('fails waiting questions when the worker crashes or the model is deleted', async () => {
        const service = await loadWeb();
        const crashed = service.embeddingModel.embed('a');
        await tick();
        worker.onerror({});
        await expect(crashed).rejects.toThrow('Worker error');
        const deleted = service.embeddingModel.embed('b');
        await tick();
        const rejection = deleted.catch((error: Error) => error.message);
        await service.deleteTopicModel();
        expect(await rejection).toBe('Model unloaded');
        expect(service.embeddingModel.ready).toBe(false);
        expect(mockDeleteFiles).toHaveBeenCalledWith(service.TOPIC_MODEL_FILES);
    });
});

describe('the model on the phone', () => {
    beforeEach(() => { mockOS = 'android'; });

    it('loads once and gives the vector', async () => {
        const { embeddingModel } = load();
        await Promise.all([embeddingModel.load(), embeddingModel.load()]);
        expect(mockSpeech.loadEmbedder.mock.calls).toEqual([['topic-dir']]);
        expect(await embeddingModel.embed('a')).toEqual(new Float32Array([1, 0]));
    });

    it('can be loaded again after a failure', async () => {
        const { embeddingModel } = load();
        mockSpeech.loadEmbedder.mockRejectedValueOnce(new Error('damaged file'));
        await expect(embeddingModel.load()).rejects.toThrow('damaged file');
        await expect(embeddingModel.embed('a')).rejects.toThrow('Model not loaded');
        await embeddingModel.load();
        expect(embeddingModel.ready).toBe(true);
    });

    it('says when the build has no speech module', async () => {
        mockHasSpeech = false;
        await expect(load().embeddingModel.load()).rejects.toThrow('Speech module missing');
    });

    it('downloads the verse vectors with the model', () => {
        const phone = load().TOPIC_MODEL_FILES;
        expect(phone.filter(file => file.includes('/embeddings/'))).toHaveLength(2);
        jest.resetModules();
        mockOS = 'web';
        expect(load().TOPIC_MODEL_FILES.filter(file => file.includes('/embeddings/'))).toEqual([]);
    });

    it('searches with the vectors saved on the device', async () => {
        const service = load();
        await service.embeddingModel.load();
        const hits = await service.searchTopics('deniz');
        expect(hits).toContainEqual({ surahNumber: 1, verseNumber: 1, level: 'strong' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('searching', () => {
    it('finds verses by meaning and by word, asking the model with its query prefix', async () => {
        const service = await loadWeb();
        const search = service.searchTopics('deniz');
        await tick();
        const [message] = worker.postMessage.mock.lastCall;
        expect(message.text).toBe('query: deniz');
        send({ type: 'result', id: message.id, vector: new Float32Array([1, 0]) });
        expect(await search).toEqual([
            { surahNumber: 1, verseNumber: 1, level: 'strong' },
            { surahNumber: 2, verseNumber: 20, level: 'keyword' },
        ]);
    });

    it('finds a verse by a tag that its text does not have', async () => {
        const service = await loadWeb();
        const search = service.searchTopics('yolculuk');
        await tick();
        send({ type: 'result', id: worker.postMessage.mock.lastCall[0].id, vector: new Float32Array([0, 1]) });
        expect(await search).toEqual([{ surahNumber: 2, verseNumber: 1, level: 'related' }]);
    });

    it('prepares once, and reads the verses again when the data changes', async () => {
        const { prepareTopicSearch } = load();
        await prepareTopicSearch();
        await prepareTopicSearch();
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(mockLoadSurah).toHaveBeenCalledTimes(2);
        mockDataListener();
        await prepareTopicSearch();
        expect(mockLoadSurah).toHaveBeenCalledTimes(4);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fetches the vectors again after a failure', async () => {
        const { prepareTopicSearch } = load();
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        await expect(prepareTopicSearch()).rejects.toThrow('offline');
        await expect(prepareTopicSearch()).resolves.toBeUndefined();
    });

    it.each([
        ['an error page', () => new Response('not found', { status: 404 })],
        ['half a file', () => new Response(new Int8Array(40))],
    ])('does not keep %s as the vectors', async (_name, answer) => {
        const { prepareTopicSearch } = load();
        const good = fetchMock.getMockImplementation()!;
        fetchMock.mockImplementation(async (url: string) => (url.endsWith('.bin') ? answer() : good(url)));
        await expect(prepareTopicSearch()).rejects.toThrow(/HTTP 404|incomplete/);
        fetchMock.mockImplementation(good);
        await expect(prepareTopicSearch()).resolves.toBeUndefined();
    });

    it('reads the verses again after a failure', async () => {
        const { prepareTopicSearch } = load();
        mockLoadSurah.mockRejectedValueOnce(new Error('no data'));
        await expect(prepareTopicSearch()).rejects.toThrow('no data');
        await expect(prepareTopicSearch()).resolves.toBeUndefined();
    });

    it('refuses verses that do not fit the vectors, and reads them again for the next search', async () => {
        mockOS = 'android';
        const service = load();
        mockLoadSurah.mockResolvedValueOnce({ verses: [] });
        await service.embeddingModel.load();
        await expect(service.searchTopics('deniz')).rejects.toThrow('does not match');
        expect(await service.searchTopics('deniz')).not.toHaveLength(0);
    });
});
