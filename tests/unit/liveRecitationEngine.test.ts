export { };

let mockOS = 'web';
jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
const mockListen = jest.fn(async () => 'phone session');
jest.mock('@/services/nativeSoundModel', () => ({ startNativeListening: (...args: []) => mockListen(...args) }));
jest.mock('@/services/verseModels', () => ({
    SURAH_SOUNDS_PATH: 'all',
    readSounds: async (path: string) => (path === 'all' ? ['Fatiha', 'Bakara'] : `file ${path}`),
}));

const g = globalThis as any;
const realFetch = global.fetch;
const realNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
const realUrl = g.URL;
const realBlob = g.Blob;

let workers: any[];
let context: any;
let tap: any;
let track: { stop: jest.Mock };
let getUserMedia: jest.Mock;

const SMALL = { id: 'quranlab' as const, files: ['model', 'tokens'], sizeMb: 73, hearsSounds: true };
const load = () => require('@/services/liveRecitationEngine') as typeof import('@/services/liveRecitationEngine');
const worker = () => workers[workers.length - 1];
const send = (data: object) => worker().onmessage({ data });
const sent = () => worker().postMessage.mock.calls.map(([message]: any) => message);
const callbacks = () => ({ onSounds: jest.fn(), onError: jest.fn() });
const speak = (length: number, value = 0.5) => tap.port.onmessage({ data: new Float32Array(length).fill(value) });

beforeEach(() => {
    jest.resetModules();
    mockOS = 'web';
    workers = [];
    track = { stop: jest.fn() };
    getUserMedia = jest.fn(async () => ({ getTracks: () => [track] }));
    g.Worker = jest.fn(() => {
        const created = { postMessage: jest.fn(), terminate: jest.fn() };
        workers.push(created);
        return created;
    });
    g.AudioContext = jest.fn(() => {
        context = {
            sampleRate: 48000,
            destination: {},
            resume: jest.fn(),
            close: jest.fn(async () => { }),
            audioWorklet: { addModule: jest.fn(async () => { }) },
            createMediaStreamSource: () => ({ connect: () => { } }),
        };
        return context;
    });
    g.AudioWorkletNode = jest.fn(() => {
        tap = { port: {}, connect: () => { } };
        return tap;
    });
    Object.defineProperty(g, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia } } });
    g.URL = { createObjectURL: () => 'blob:tap', revokeObjectURL: () => { } };
    g.Blob = class { };
});

afterEach(() => {
    global.fetch = realFetch;
    g.URL = realUrl;
    g.Blob = realBlob;
    if (realNavigator) Object.defineProperty(g, 'navigator', realNavigator);
    else delete g.navigator;
    delete g.Worker;
    delete g.AudioContext;
    delete g.AudioWorkletNode;
    delete g.caches;
});

describe('is the model there', () => {
    const cacheOf = (count: number) => ({ open: async () => ({ keys: async () => Array(count).fill({}) }) });

    it.each([[0, false], [1, false], [2, true]])('with %i files saved: %s', async (count, expected) => {
        g.caches = cacheOf(count);
        expect(await load().isLiveModelDownloaded()).toBe(expected);
    });

    it('not without storage, when it is refused, or on the phone', async () => {
        expect(await load().isLiveModelDownloaded()).toBe(false);
        g.caches = { open: async () => { throw new Error('private window'); } };
        expect(await load().isLiveModelDownloaded()).toBe(false);
        g.caches = cacheOf(2);
        mockOS = 'android';
        jest.resetModules();
        expect(await load().isLiveModelDownloaded()).toBe(false);
        const { isLiveRecitationSupported } = load();
        expect(isLiveRecitationSupported(null)).toBe(false);
        expect(isLiveRecitationSupported(SMALL)).toBe(true);
        mockOS = 'web';
        jest.resetModules();
        expect(load().isLiveRecitationSupported(null)).toBe(true);
    });
});

describe('starting the engine', () => {
    it('reports progress until ready, with one worker', async () => {
        const { loadLiveEngine } = load();
        const onProgress = jest.fn();
        const loading = loadLiveEngine(onProgress);
        send({ type: 'progress', fraction: 0.5 });
        send({ type: 'ready' });
        await loading;
        expect(onProgress).toHaveBeenCalledWith(0.5);
        const again = loadLiveEngine(onProgress);
        send({ type: 'ready' });
        await again;
        expect(workers).toHaveLength(1);
    });

    it.each([
        ['an error message', () => send({ type: 'error', message: 'no memory' })],
        ['a crash', () => worker().onerror({ message: 'no memory' })],
    ])('starts afresh after %s', async (_name, breakIt) => {
        const { loadLiveEngine } = load();
        const loading = loadLiveEngine(() => { });
        breakIt();
        await expect(loading).rejects.toThrow('no memory');
        expect(workers[0].terminate).toHaveBeenCalled();
        const again = loadLiveEngine(() => { });
        expect(workers).toHaveLength(2);
        send({ type: 'ready' });
        await expect(again).resolves.toBeUndefined();
    });
});

describe('listening', () => {
    it('sends the microphone in tenths of a second, and the rest on stop', async () => {
        const { startLiveSession } = load();
        const session = await startLiveSession(callbacks());
        speak(3000);
        expect(sent().map((m: any) => m.type)).toEqual(['start']);
        speak(3000);
        const audio = () => sent().filter((m: any) => m.type === 'audio');
        expect(audio().map((m: any) => [m.samples.length, m.sampleRate])).toEqual([[3000, 48000]]);
        const stopped = session.stop();
        expect(audio().map((m: any) => m.samples.length)).toEqual([3000, 3000]);
        expect(sent().at(-1).type).toBe('end');
        expect(track.stop).toHaveBeenCalled();
        expect(context.close).toHaveBeenCalled();
        send({ type: 'ended', id: sent().at(-1).id });
        await stopped;
    });

    it('passes on what is heard, also while finishing, and nothing afterwards', async () => {
        const { startLiveSession } = load();
        const listener = callbacks();
        const session = await startLiveSession(listener);
        const { id } = sent()[0];
        send({ type: 'sounds', id, sounds: [1] });
        const stopped = session.stop();
        send({ type: 'sounds', id, sounds: [2] });
        send({ type: 'ended', id });
        await stopped;
        send({ type: 'sounds', id, sounds: [3] });
        expect(listener.onSounds.mock.calls).toEqual([[[1]], [[2]]]);
    });

    it('listens with the picked model when it hears sounds', async () => {
        const { startLiveSession } = load();
        await startLiveSession(callbacks(), SMALL);
        expect(g.Worker.mock.lastCall[0]).toContain('/workers/sound-model-worker.js');
        expect(sent()[0]).toMatchObject({ type: 'start', files: ['model', 'tokens'] });
        const first = worker();
        await startLiveSession(callbacks());
        expect(first.terminate).toHaveBeenCalled();
        expect(g.Worker.mock.lastCall[0]).toContain('/workers/muaalem-worker.js');
    });

    it('drops a cancelled session, leaving the next one alone', async () => {
        const { startLiveSession } = load();
        const first = callbacks();
        const old = await startLiveSession(first);
        const oldId = sent()[0].id;
        old.cancel();
        expect(sent().at(-1)).toEqual({ type: 'cancel', id: oldId });
        const second = callbacks();
        await startLiveSession(second);
        const count = sent().length;
        send({ type: 'sounds', id: oldId, sounds: [1] });
        old.cancel();
        await old.stop();
        expect(sent()).toHaveLength(count);
        expect(first.onSounds).not.toHaveBeenCalled();
        send({ type: 'sounds', id: sent().at(-1).id, sounds: [2] });
        expect(second.onSounds).toHaveBeenCalledWith([2]);
    });

    it('tells the listener when the engine breaks, and a waiting stop still finishes', async () => {
        const { startLiveSession } = load();
        const listener = callbacks();
        const session = await startLiveSession(listener);
        const stopped = session.stop();
        worker().onerror({});
        await stopped;
        expect(listener.onError).toHaveBeenCalledWith(new Error('Worker error'));
        await expect(session.stop()).resolves.toBeUndefined();
    });

    it.each([
        ['the microphone is refused', () => getUserMedia.mockRejectedValueOnce(new Error('NotAllowed'))],
        ['the audio tap cannot start', () => {
            g.URL.createObjectURL = () => { throw new Error('NotAllowed'); };
        }],
    ])('rejects and frees the audio when %s', async (_name, breakIt) => {
        breakIt();
        await expect(load().startLiveSession(callbacks())).rejects.toThrow('NotAllowed');
        expect(context.close).toHaveBeenCalled();
        expect(workers).toHaveLength(0);
    });
});

it('listens with the native module on the phone', async () => {
    mockOS = 'android';
    const listener = callbacks();
    expect(await load().startLiveSession(listener, SMALL)).toBe('phone session');
    expect(mockListen).toHaveBeenCalledWith(SMALL, listener);
    expect(getUserMedia).not.toHaveBeenCalled();
});

it('reads how the surah sounds from its own file, or from the one the phone keeps', async () => {
    expect(await load().loadSurahSounds(93)).toBe('file /phonemes/93.json');
    mockOS = 'android';
    jest.resetModules();
    expect(await load().loadSurahSounds(2)).toBe('Bakara');
});
