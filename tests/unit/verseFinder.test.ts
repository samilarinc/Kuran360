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
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => mockPicked }));
jest.mock('@/data/quranData', () => ({
    quranData: { surahs: [{ number: 112 }, { number: 113 }] },
    loadSurah: (number: number) => mockLoadSurah(number),
    onQuranDataChanged: (listener: () => void) => { mockDataListener = listener; },
}));
jest.mock('@/services/verseModels', () => ({ getModelDir: (model: { id: string }) => `dir/${model.id}` }));
const mockLoadSound = jest.fn(async (_model: object) => { });
jest.mock('@/services/nativeSoundModel', () => ({
    loadNativeSoundModel: (picked: object) => mockLoadSound(picked),
    hearSounds: async () => ({ sounds: [{ id: 3, scores: [] }, { id: 31, scores: [] }], ms: 4 }),
    requestMicrophone: async () => { if (mockGranted !== 'granted') throw new Error('Microphone permission denied'); },
}));
jest.mock('../../modules/quran-speech', () => ({
    QuranSpeech: mockSpeech,
    takeSamples: (samples: { length: number }) => new Float32Array(samples.length),
}));

const load = () => require('@/services/verseFinder') as typeof import('@/services/verseFinder');
const model = (id: string) => ({ id, files: [], sizeMb: 1 }) as unknown as VerseModel;
const FAST = model('fastconformer');

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'android';
    mockGranted = 'granted';
    mockPicked = { canceled: true };
});

it('counts on the native module on the phone', () => {
    expect(load().getDeviceSupport()).toEqual({ isWeb: false, secureContext: true, microphone: true, worker: true });
});

describe('a recitation the model hears nothing in', () => {
    const speech = new Float32Array(16000).fill(0.5);
    const padded = new Float32Array(48000);
    padded.set(speech, 16000);

    it('is tried again without the silence around it', async () => {
        const { speechModel } = load();
        await speechModel.load(FAST);
        mockSpeech.transcribe.mockResolvedValueOnce({ text: '', ms: 3 });
        expect(await speechModel.transcribe(padded)).toEqual({ text: 'قل هو الله احد', ms: 8 });
        const lengths = (mockSpeech.putSamples.mock.calls as unknown as Float32Array[][]).map(([audio]) => audio.length);
        expect(lengths).toEqual([48000, 16000 + 2 * 1600]);
    });

    it('is not tried again when there is no silence to cut', async () => {
        const { speechModel } = load();
        await speechModel.load(FAST);
        mockSpeech.transcribe.mockResolvedValueOnce({ text: '', ms: 3 });
        expect((await speechModel.transcribe(speech)).text).toBe('');
        expect(mockSpeech.transcribe).toHaveBeenCalledTimes(1);
    });

    it('keeps a silent recording as it is', () => {
        expect(load().trimSilence(new Float32Array(16000))).toHaveLength(16000);
    });
});

describe('the speech model on the phone', () => {
    it('loads once, and again only for another model', async () => {
        const { speechModel } = load();
        await Promise.all([speechModel.load(FAST), speechModel.load(FAST)]);
        expect(mockSpeech.loadModel.mock.calls).toEqual([['dir/fastconformer']]);
        expect(speechModel).toMatchObject({ ready: true, modelId: 'fastconformer' });
        await speechModel.load(model('other'));
        expect(mockSpeech.loadModel).toHaveBeenLastCalledWith('dir/other');
    });

    it('runs a model that hears sounds on its own, and passes the sounds on', async () => {
        const { speechModel } = load();
        const small = { ...model('quranlab'), hearsSounds: true };
        await speechModel.load(small);
        expect(mockLoadSound).toHaveBeenCalledWith(small);
        expect(mockSpeech.loadModel).not.toHaveBeenCalled();
        const { text, sounds } = await speechModel.transcribe(new Float32Array(3));
        expect(Array.from(text)).toHaveLength(2);
        expect(sounds?.map(({ id }) => id)).toEqual([3, 31]);
        expect(mockSpeech.transcribe).not.toHaveBeenCalled();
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

    it('starts the other worker for a model that hears sounds, and passes the sounds on', async () => {
        const { speechModel } = load();
        const loading = speechModel.load({ ...FAST, hearsSounds: true });
        expect(worker.url).toContain('/workers/sound-model-worker.js');
        worker.onmessage({ data: { type: 'ready' } });
        await loading;
        const result = speechModel.transcribe(new Float32Array([0.5]));
        await Promise.resolve();
        await Promise.resolve();
        const sounds = [{ id: 2, scores: [] }];
        worker.onmessage({ data: { type: 'result', text: 'ء', sounds, ms: 3 } });
        expect(await result).toEqual({ text: 'ء', sounds, ms: 3 });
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
        const [best] = await matchTranscript({ text: 'قل هو الله احد' });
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
