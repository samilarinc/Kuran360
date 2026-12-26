import type { DeviceSupport } from '@/services/verseFinder';
import type { VerseModel } from '@/services/verseModels';

let mockOS = 'android';
let mockGranted = 'granted';
let mockPicked: { canceled: boolean; assets?: { uri: string; size?: number }[] } = { canceled: true };
let mockDataListener: () => void = () => { };
const mockSamples = { handle: 7, length: 3, truncated: true };
const mockSpeech = {
    loadModel: jest.fn(async (_dir: string) => { }),
    unloadModel: jest.fn(async () => { }),
    putSamples: jest.fn(() => 7),
    transcribe: jest.fn(async () => ({ text: 'قل هو الله احد', ms: 5 })),
    decodeFile: jest.fn(async () => mockSamples),
    startRecording: jest.fn(async () => { }),
    stopRecording: jest.fn(async () => mockSamples),
    cancelRecording: jest.fn(),
};
const mockLoadSurah = jest.fn(async (number: number) => ({
    verses: number === 112
        ? [{ number: 1, arabicText: 'قُلْ هُوَ اللَّهُ أَحَدٌ' }, { number: 2, arabicText: 'اللَّهُ الصَّمَدُ' }]
        : [{ number: 1, arabicText: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ' }, { number: 2, arabicText: 'مِنْ شَرِّ مَا خَلَقَ' }],
}));

jest.mock('react-native', () => ({
    Platform: { get OS() { return mockOS; } },
    PermissionsAndroid: { PERMISSIONS: { RECORD_AUDIO: 'mic' }, RESULTS: { GRANTED: 'granted' }, request: async () => mockGranted },
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => mockPicked }));
jest.mock('@/data/quranData', () => ({
    quranData: { surahs: [{ number: 112 }, { number: 113 }] },
    loadSurah: (number: number) => mockLoadSurah(number),
    onQuranDataChanged: (listener: () => void) => { mockDataListener = listener; },
}));
jest.mock('@/services/verseModels', () => ({ getModelDir: (model: { id: string }) => `dir/${model.id}` }));
jest.mock('../../modules/quran-speech', () => ({
    QuranSpeech: mockSpeech,
    takeSamples: (samples: { length: number }) => new Float32Array(samples.length),
}));

const load = () => require('@/services/verseFinder') as typeof import('@/services/verseFinder');
const model = (id: VerseModel['id'], requires?: VerseModel['requires']): VerseModel =>
    ({ id, worker: requires ? 'whisper' : 'fastconformer', engine: 'wasm', requires, files: [], sizeMb: 1 });
const FAST = model('fastconformer');

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'android';
    mockGranted = 'granted';
    mockPicked = { canceled: true };
});

describe('which models a device can run', () => {
    const support = (changes: Partial<DeviceSupport>): DeviceSupport => ({
        isWeb: true, secureContext: true, webgpu: 'available', softwareGpu: false, shaderF16: true, microphone: true, worker: true, ...changes,
    });

    it.each([
        ['nothing special needed', FAST, { webgpu: 'unsupported' }, null],
        ['no WebGPU', model('whisper-webgpu', 'webgpu'), { webgpu: 'noAdapter' }, 'webgpu'],
        ['WebGPU on the processor', model('whisper-webgpu', 'webgpu'), { softwareGpu: true }, 'software'],
        ['no half precision', model('whisper-webgpu-fp16', 'shader-f16'), { shaderF16: false }, 'shader-f16'],
        ['everything there', model('whisper-webgpu-fp16', 'shader-f16'), {}, null],
    ] as const)('%s', (_name, asked, changes, reason) => {
        const { getUnsupportedReason, isModelSupported } = load();
        expect(getUnsupportedReason(asked, support(changes))).toBe(reason);
        expect(isModelSupported(asked, support(changes))).toBe(reason === null);
    });

    it('counts on the native module on the phone', async () => {
        expect(await load().checkDeviceSupport()).toMatchObject({ isWeb: false, webgpu: 'unsupported', microphone: true, worker: true });
    });
});

describe('the speech model on the phone', () => {
    it('loads once, and again only for another model', async () => {
        const { speechModel } = load();
        await Promise.all([speechModel.load(FAST), speechModel.load(FAST)]);
        expect(mockSpeech.loadModel.mock.calls).toEqual([['dir/fastconformer']]);
        expect(speechModel).toMatchObject({ ready: true, modelId: 'fastconformer' });
        await speechModel.load(model('whisper-cpu'));
        expect(mockSpeech.loadModel).toHaveBeenLastCalledWith('dir/whisper-cpu');
    });

    it('can be loaded again after a failure', async () => {
        const { speechModel } = load();
        mockSpeech.loadModel.mockRejectedValueOnce(new Error('damaged file'));
        await expect(speechModel.load(FAST)).rejects.toThrow('damaged file');
        expect(speechModel).toMatchObject({ ready: false, modelId: null });
        await speechModel.load(FAST);
        expect(speechModel.ready).toBe(true);
    });

    it('transcribes only with a model', async () => {
        const { speechModel } = load();
        await expect(speechModel.transcribe(new Float32Array(3))).rejects.toThrow('Model not loaded');
        await speechModel.load(FAST);
        expect((await speechModel.transcribe(new Float32Array(3))).text).toBe('قل هو الله احد');
    });
});

describe('the speech model in the browser', () => {
    const g = globalThis as any;
    let worker: any;

    beforeEach(() => {
        mockOS = 'web';
        g.Worker = jest.fn((url: string) => {
            worker = { url, postMessage: jest.fn(), terminate: jest.fn() };
            return worker;
        });
    });
    afterEach(() => { delete g.Worker; });

    it('sends a copy of the sound to the worker and gives back the text', async () => {
        const { speechModel } = load();
        const loading = speechModel.load(FAST);
        expect(worker.url).toBe('/workers/fastconformer-worker.js');
        worker.onmessage({ data: { type: 'ready' } });
        await loading;
        const audio = new Float32Array([0.5]);
        const result = speechModel.transcribe(audio);
        await Promise.resolve();
        await Promise.resolve();
        const [message] = worker.postMessage.mock.lastCall;
        expect(message.type).toBe('transcribe');
        expect(message.audio).not.toBe(audio);
        worker.onmessage({ data: { type: 'result', text: 'metin', ms: 3 } });
        expect(await result).toEqual({ text: 'metin', ms: 3 });
    });

    it('stops the worker when the model cannot load', async () => {
        const { speechModel } = load();
        const loading = speechModel.load(FAST);
        worker.onmessage({ data: { type: 'error', message: 'no memory' } });
        await expect(loading).rejects.toThrow('no memory');
        expect(worker.terminate).toHaveBeenCalled();
        expect(speechModel.modelId).toBeNull();
    });

    it('a transcription waiting for its answer fails when the model is freed', async () => {
        const { speechModel } = load();
        const loading = speechModel.load(FAST);
        worker.onmessage({ data: { type: 'ready' } });
        await loading;
        const result = speechModel.transcribe(new Float32Array(1));
        await Promise.resolve();
        await Promise.resolve();
        speechModel.unload();
        await expect(result).rejects.toThrow('Model unloaded');
    });
});

describe('sound on the phone', () => {
    it('records after the permission, and not without it', async () => {
        const { startRecording } = load();
        const recording = await startRecording();
        expect(await recording.stop()).toHaveLength(3);
        recording.cancel();
        expect(mockSpeech.cancelRecording).toHaveBeenCalled();
        mockGranted = 'denied';
        await expect(startRecording()).rejects.toThrow('Microphone permission denied');
        expect(mockSpeech.startRecording).toHaveBeenCalledTimes(1);
    });

    it('takes a picked file, unless it is cancelled or too big', async () => {
        const { FILE_TOO_LARGE, MAX_FILE_MB, pickAudioFile } = load();
        expect(await pickAudioFile()).toBeNull();
        mockPicked = { canceled: false, assets: [{ uri: 'a.mp3', size: MAX_FILE_MB * 1e6 + 1 }] };
        await expect(pickAudioFile()).rejects.toThrow(FILE_TOO_LARGE);
        mockPicked = { canceled: false, assets: [{ uri: 'a.mp3', size: 1000 }] };
        expect(await pickAudioFile()).toMatchObject({ truncated: true });
    });

    it('finds the loudest sample', () => {
        const { getPeakLevel } = load();
        expect(getPeakLevel(new Float32Array([0.25, -0.5, 0]))).toBe(0.5);
        expect(getPeakLevel(new Float32Array([-3]))).toBe(1);
        expect(getPeakLevel(new Float32Array())).toBe(0);
    });
});

describe('finding the verse', () => {
    it('matches the text, reading the verses once until the data changes', async () => {
        const { matchTranscript, prepareVerseIndex } = load();
        await prepareVerseIndex();
        const [best] = await matchTranscript('قل هو الله احد');
        expect(best).toMatchObject({ surahNumber: 112 });
        expect(mockLoadSurah).toHaveBeenCalledTimes(2);
        mockDataListener();
        await prepareVerseIndex();
        expect(mockLoadSurah).toHaveBeenCalledTimes(4);
    });

    it('reads the verses again after a failure', async () => {
        const { prepareVerseIndex } = load();
        mockLoadSurah.mockRejectedValueOnce(new Error('no data'));
        await expect(prepareVerseIndex()).rejects.toThrow('no data');
        await expect(prepareVerseIndex()).resolves.toBeUndefined();
    });
});
