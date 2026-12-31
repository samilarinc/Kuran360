export { };

const TOKENS = '<blk> 0\nب 1\nبَ 2\nتت 3\n';
/** One row of the four tokens' scores, the given one the best. */
const row = (best: number) => [0, 1, 2, 3].map(token => (token === best ? -0.1 : -5));

let mockScores: number[] = [];
let mockGranted = 'granted';
let mockListeners: Record<string, (event: any) => void> = {};
const mockSpeech = {
    putSamples: () => 1,
    loadSoundModel: jest.fn(async (_path: string) => { }),
    hearSounds: async () => ({ handle: 1, ms: 9 }),
    startListening: jest.fn(async (_id: number) => { }),
    stopListening: jest.fn(async () => ({ handle: 1 })),
    cancelListening: jest.fn(),
    addListener: (name: string, listener: (event: any) => void) => {
        mockListeners[name] = listener;
        return { remove: () => { delete mockListeners[name]; } };
    },
};
jest.mock('react-native', () => ({
    Platform: { OS: 'android' },
    PermissionsAndroid: { PERMISSIONS: { RECORD_AUDIO: 'mic' }, RESULTS: { GRANTED: 'granted' }, request: async () => mockGranted },
}));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: async () => TOKENS }));
jest.mock('@/services/verseModels', () => ({ getModelDir: () => '/models/small', getLocalPath: (url: string) => url }));
jest.mock('../../modules/quran-speech', () => ({
    get QuranSpeech() { return mockSpeech; },
    takeSamples: () => Float32Array.from(mockScores),
}));

const load = () => require('@/services/nativeSoundModel') as typeof import('@/services/nativeSoundModel');
const MODEL = { id: 'quranlab' as const, files: ['https://x/net.onnx', 'https://x/tokens.txt'], sizeMb: 1, hearsSounds: true };
const callbacks = () => ({ onSounds: jest.fn(), onError: jest.fn() });
const hear = (id: number, ...rows: number[]) => {
    mockScores = rows.flatMap(row);
    mockListeners.onHeard({ id, handle: 1 });
};
const texts = (listener: ReturnType<typeof callbacks>) => {
    const { soundsToText } = require('@/utils/soundDecoder') as typeof import('@/utils/soundDecoder');
    return listener.onSounds.mock.calls.map(([sounds]) => soundsToText(sounds));
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockGranted = 'granted';
    mockListeners = {};
});

it('writes down a recording, once for every sound that lasts', async () => {
    const { hearSounds, loadNativeSoundModel } = load();
    await loadNativeSoundModel(MODEL);
    expect(mockSpeech.loadSoundModel).toHaveBeenCalledWith('/models/small/net.onnx');
    mockScores = [0, 2, 2, 0, 3, 3].flatMap(row);
    const { sounds, ms } = await hearSounds(new Float32Array(1));
    const { soundsToText } = require('@/utils/soundDecoder') as typeof import('@/utils/soundDecoder');
    expect(soundsToText(sounds)).toBe('بَت');
    expect(sounds[0].scores[sounds[0].id]).toBeCloseTo(-0.1);
    expect(ms).toBe(9);
});

it('follows live, joining a sound cut in two and finishing with the rest', async () => {
    const listener = callbacks();
    const session = await load().startNativeListening(MODEL, listener);
    const id = mockSpeech.startListening.mock.calls[0][0];
    hear(id, 1, 1);
    expect(listener.onSounds).not.toHaveBeenCalled();
    hear(id, 1, 3);
    hear(id - 1, 2, 0);
    mockScores = row(3);
    await session.stop();
    expect(texts(listener)).toEqual(['ب', 'ت']);
    expect(mockListeners).toEqual({});
});

it('says when listening breaks, but not after it was cancelled', async () => {
    const { startNativeListening } = load();
    const broken = callbacks();
    await startNativeListening(MODEL, broken);
    mockListeners.onListeningError({ id: mockSpeech.startListening.mock.calls[0][0], message: 'no memory' });
    expect(broken.onError).toHaveBeenCalledWith(new Error('no memory'));
    const left = callbacks();
    (await startNativeListening(MODEL, left)).cancel();
    expect(mockSpeech.cancelListening).toHaveBeenCalled();
    expect(mockListeners).toEqual({});
});

it('does not listen without the permission or the microphone', async () => {
    const { startNativeListening } = load();
    mockGranted = 'denied';
    await expect(startNativeListening(MODEL, callbacks())).rejects.toThrow('permission');
    mockGranted = 'granted';
    mockSpeech.startListening.mockRejectedValueOnce(new Error('Microphone unavailable'));
    await expect(startNativeListening(MODEL, callbacks())).rejects.toThrow('unavailable');
    expect(mockListeners).toEqual({});
});
