import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { loadSurah, onQuranDataChanged, quranData } from '@/data/quranData';
import { buildVerseIndex, findVerses, MatcherVerse, SOUNDS, toSkeleton, VerseIndex, verseLength, VerseMatch } from '@/utils/verseMatcher';
import type { HeardSound } from '@/utils/phonemeAligner';
import { SOUND_WORKER } from '@/services/liveRecitationEngine';
import { hearSounds, loadNativeSoundModel, requestMicrophone } from '@/services/nativeSoundModel';
import { getModelDir, readSounds, VERSE_SOUNDS_PATH, VerseModel, VerseModelId } from '@/services/verseModels';
import { soundsToText } from '@/utils/soundDecoder';
import { QuranSpeech, takeSamples } from '../../modules/quran-speech';

/**
 * Plumbing for the verse finder: device capability checks, microphone recording, and the
 * speech model. On the web the model runs in a worker under public/workers/ so the UI stays
 * responsive; on Android everything runs in the native module in modules/quran-speech/.
 */

export const SAMPLE_RATE = 16000;
export const MAX_RECORDING_SECONDS = 15;
/** A file is read from its start, up to this much */
export const MAX_FILE_SECONDS = 30;
export const MAX_FILE_MB = 50;

const g = globalThis as any;

export interface DeviceSupport {
    isWeb: boolean;
    /** The microphone is only exposed on HTTPS (or localhost) pages. */
    secureContext: boolean;
    microphone: boolean;
    /** A speech model can run: a web worker, or the native module on Android. */
    worker: boolean;
}

export const getDeviceSupport = (): DeviceSupport => {
    const isWeb = Platform.OS === 'web';
    return {
        isWeb,
        secureContext: !isWeb || g.isSecureContext !== false,
        microphone: isWeb ? !!g.navigator?.mediaDevices?.getUserMedia && typeof g.MediaRecorder !== 'undefined' : !!QuranSpeech,
        worker: isWeb ? typeof g.Worker !== 'undefined' : !!QuranSpeech,
    };
};

type Pending = { resolve: (value: any) => void; reject: (error: Error) => void };

export interface Transcript {
    /** Arabic text, or the sounds as letters when the model hears sounds. */
    text: string;
    /** Only from a model that hears sounds. */
    sounds?: HeardSound[];
    ms: number;
}

interface SpeechModel {
    /** The model loaded (or loading). */
    modelId: VerseModelId | null;
    ready: boolean;
    /** Frees the model, e.g. before its files are deleted. */
    unload(): void;
    /** Loads the model from the downloaded files; reuses it if already loaded. */
    load(model: VerseModel): Promise<void>;
    transcribe(audio: Float32Array): Promise<Transcript>;
}

const FRAME = SAMPLE_RATE / 50;
/** Kept around the speech, so soft first and last letters survive */
const TRIM_MARGIN = SAMPLE_RATE / 10;

/** The recording without the silence before and after the speech. */
export const trimSilence = (audio: Float32Array): Float32Array => {
    const levels: number[] = [];
    for (let start = 0; start + FRAME <= audio.length; start += FRAME) {
        let sum = 0;
        for (let i = start; i < start + FRAME; i++) sum += audio[i] * audio[i];
        levels.push(Math.sqrt(sum / FRAME));
    }
    const threshold = levels.reduce((max, level) => Math.max(max, level), 0) * 0.08;
    const first = levels.findIndex(level => level > threshold);
    if (first < 0) return audio;
    let last = levels.length - 1;
    while (levels[last] <= threshold) last--;
    return audio.slice(Math.max(0, first * FRAME - TRIM_MARGIN), (last + 1) * FRAME + TRIM_MARGIN);
};

abstract class BaseSpeechModel {
    protected abstract run(audio: Float32Array): Promise<Transcript>;

    /**
     * The model sometimes hears nothing at all in a clear short recitation (the Basmala above all),
     * depending on the silence around it. Without that silence it does; noise alone still gives no text.
     */
    async transcribe(audio: Float32Array): Promise<Transcript> {
        const result = await this.run(audio);
        if (result.text.trim()) return result;
        const speech = trimSilence(audio);
        if (speech.length === audio.length) return result;
        const retried = await this.run(speech);
        return { ...retried, ms: result.ms + retried.ms };
    }
}

/** Keeps one speech model loaded in its worker (public/workers/) across screen visits. */
class WorkerSpeechModel extends BaseSpeechModel implements SpeechModel {
    private worker: any = null;
    private loadPromise: Promise<void> | null = null;
    private pendingTranscribe: Pending | null = null;
    /** The model loaded (or loading) in the worker. */
    modelId: VerseModelId | null = null;
    ready = false;

    private failAll(error: Error) {
        this.pendingTranscribe?.reject(error);
        this.pendingTranscribe = null;
    }

    /** Stops the worker and frees the model, e.g. before its files are deleted. */
    unload() {
        this.worker?.terminate();
        this.worker = null;
        this.loadPromise = null;
        this.modelId = null;
        this.ready = false;
        this.failAll(new Error('Model unloaded'));
    }

    /** Starts the model in its worker from the downloaded files; reuses it if already loaded. */
    load(model: VerseModel): Promise<void> {
        if (this.modelId !== model.id) this.unload();
        if (this.loadPromise !== null) return this.loadPromise;
        this.modelId = model.id;

        // Not under /verse-finder/: a folder named like the page route makes the server answer
        // the page URL with that folder (403) instead of the app
        const worker = new g.Worker(model.hearsSounds ? SOUND_WORKER : '/workers/fastconformer-worker.js', { type: 'module' });
        this.worker = worker;
        this.loadPromise = new Promise<void>((resolve, reject) => {
            const fail = (error: Error) => {
                if (this.pendingTranscribe) this.failAll(error);
                else {
                    this.unload();
                    reject(error);
                }
            };
            worker.onerror = (event: any) => fail(new Error(event?.message || 'Worker error'));
            worker.onmessage = ({ data }: any) => {
                if (data.type === 'ready') {
                    this.ready = true;
                    resolve();
                } else if (data.type === 'result') {
                    this.pendingTranscribe?.resolve({ text: data.text, sounds: data.sounds, ms: data.ms });
                    this.pendingTranscribe = null;
                } else if (data.type === 'error') {
                    fail(new Error(data.message));
                }
            };
            worker.postMessage({ type: 'load', files: model.files });
        });
        return this.loadPromise;
    }

    protected async run(audio: Float32Array): Promise<Transcript> {
        if (this.loadPromise === null) throw new Error('Model not loaded');
        await this.loadPromise;
        // Send a copy: transferring detaches the buffer, and the caller keeps the audio for playback
        const copy = audio.slice();
        return new Promise((resolve, reject) => {
            this.pendingTranscribe = { resolve, reject };
            this.worker.postMessage({ type: 'transcribe', audio: copy }, [copy.buffer]);
        });
    }
}

/** Keeps the model loaded in the native module (Android) across screen visits. */
class NativeSpeechModel extends BaseSpeechModel implements SpeechModel {
    private loadPromise: Promise<void> | null = null;
    private hearsSounds = false;
    modelId: VerseModelId | null = null;
    ready = false;

    unload() {
        this.loadPromise = null;
        this.modelId = null;
        this.ready = false;
        void QuranSpeech?.unloadModel();
    }

    load(model: VerseModel): Promise<void> {
        if (this.modelId !== model.id) this.unload();
        if (this.loadPromise !== null) return this.loadPromise;
        if (!QuranSpeech) return Promise.reject(new Error('Speech module missing'));
        this.modelId = model.id;
        this.hearsSounds = !!model.hearsSounds;
        const loading = this.hearsSounds ? loadNativeSoundModel(model) : QuranSpeech.loadModel(getModelDir(model));
        this.loadPromise = loading.then(
            () => {
                this.ready = true;
            },
            error => {
                this.unload();
                throw error;
            },
        );
        return this.loadPromise;
    }

    protected async run(audio: Float32Array): Promise<Transcript> {
        if (this.loadPromise === null || !QuranSpeech) throw new Error('Model not loaded');
        await this.loadPromise;
        if (this.hearsSounds) {
            const { sounds, ms } = await hearSounds(audio);
            return { text: soundsToText(sounds), sounds, ms };
        }
        return QuranSpeech.transcribe(QuranSpeech.putSamples(audio));
    }
}

export const speechModel: SpeechModel = Platform.OS === 'web' ? new WorkerSpeechModel() : new NativeSpeechModel();

/** Decodes an audio (or video) blob into 16 kHz mono samples. */
const decodeAudio = async (blob: Blob): Promise<Float32Array> => {
    // Decoding through a 16 kHz context resamples to what the models expect
    const context = new g.AudioContext({ sampleRate: SAMPLE_RATE });
    try {
        const buffer = await context.decodeAudioData(await blob.arrayBuffer());
        return new Float32Array(buffer.getChannelData(0));
    } finally {
        context.close();
    }
};

export interface PickedAudio {
    audio: Float32Array;
    /** The file was longer than MAX_FILE_SECONDS, so only its beginning is kept. */
    truncated: boolean;
}

/** Message of the error pickAudioFile rejects with for files too big to decode in the browser. */
export const FILE_TOO_LARGE = 'file-too-large';

const pickAudioFileNative = async (): Promise<PickedAudio | null> => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/*'], copyToCacheDirectory: false });
    const file = result.assets?.[0];
    if (result.canceled || !file) return null;
    if (file.size && file.size > MAX_FILE_MB * 1e6) throw new Error(FILE_TOO_LARGE);
    const decoded = await QuranSpeech!.decodeFile(file.uri, MAX_FILE_SECONDS);
    return { audio: takeSamples(decoded), truncated: decoded.truncated };
};

/** Lets the user choose an audio or video file; resolves null if they cancel. */
export const pickAudioFile = (): Promise<PickedAudio | null> =>
    Platform.OS !== 'web' ? pickAudioFileNative() : new Promise((resolve, reject) => {
        const input = g.document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*,video/*,.opus,.m4a,.ogg,.mp3,.wav';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return resolve(null);
            if (file.size > MAX_FILE_MB * 1e6) return reject(new Error(FILE_TOO_LARGE));
            try {
                const audio = await decodeAudio(file);
                const limit = MAX_FILE_SECONDS * SAMPLE_RATE;
                resolve({ audio: audio.length > limit ? audio.slice(0, limit) : audio, truncated: audio.length > limit });
            } catch (error) {
                reject(error);
            }
        };
        input.oncancel = () => resolve(null);
        input.click();
    });

export interface Recording {
    /** Stops recording and returns 16 kHz mono samples. */
    stop: () => Promise<Float32Array>;
    cancel: () => void;
    /** How loud the microphone is right now, 0–1; the native recorder doesn't report it. */
    getLevel?: () => number;
}

/** Reads a live stream's loudness; the audio context only opens on the first reading. */
const createLevelMeter = (stream: any) => {
    let context: any = null;
    let analyser: any = null;
    let samples = new Float32Array(0);
    return {
        read: (): number => {
            if (!context) {
                context = new g.AudioContext();
                analyser = context.createAnalyser();
                analyser.fftSize = 1024;
                samples = new Float32Array(analyser.fftSize);
                context.createMediaStreamSource(stream).connect(analyser);
            }
            analyser.getFloatTimeDomainData(samples);
            const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
            // Speech rarely passes an RMS of 0.2, and the square root lifts quiet reciting
            return Math.min(1, Math.sqrt(rms / 0.2));
        },
        close: () => {
            void context?.close();
        },
    };
};

const startRecordingNative = async (): Promise<Recording> => {
    await requestMicrophone();
    await QuranSpeech!.startRecording();
    return {
        stop: async () => takeSamples(await QuranSpeech!.stopRecording()),
        cancel: () => QuranSpeech!.cancelRecording(),
    };
};

export const startRecording = async (): Promise<Recording> => {
    if (Platform.OS !== 'web') return startRecordingNative();
    const stream = await g.navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
    const recorder = new g.MediaRecorder(stream);
    const chunks: any[] = [];
    recorder.ondataavailable = (event: any) => {
        if (event.data?.size) chunks.push(event.data);
    };
    const stopped = new Promise<void>(resolve => {
        recorder.onstop = () => resolve();
    });
    const meter = createLevelMeter(stream);
    let released = false;
    const release = () => {
        if (released) return;
        released = true;
        meter.close();
        stream.getTracks().forEach((track: any) => track.stop());
    };
    recorder.start();

    return {
        stop: async () => {
            if (recorder.state !== 'inactive') recorder.stop();
            await stopped;
            release();
            return decodeAudio(new g.Blob(chunks, { type: recorder.mimeType }));
        },
        cancel: () => {
            if (recorder.state !== 'inactive') recorder.stop();
            release();
        },
        getLevel: () => (released ? 0 : meter.read()),
    };
};

/** Loudest sample, 0–1: near 0 means the microphone picked up silence. */
export const getPeakLevel = (audio: Float32Array): number => {
    let peak = 0;
    for (let i = 0; i < audio.length; i++) peak = Math.max(peak, Math.abs(audio[i]));
    return Math.min(1, peak);
};

/** Plays recorded 16 kHz samples back; resolves when playback ends. */
export const playRecording = async (audio: Float32Array): Promise<void> => {
    if (Platform.OS !== 'web') return QuranSpeech!.play(QuranSpeech!.putSamples(audio));
    const context = new g.AudioContext();
    const buffer = context.createBuffer(1, audio.length, SAMPLE_RATE);
    buffer.copyToChannel(audio, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    await new Promise<void>(resolve => {
        source.onended = () => resolve();
        source.start();
    });
    context.close();
};

let indexPromise: Promise<VerseIndex> | null = null;
onQuranDataChanged(() => { indexPromise = null; });

/** Builds the search index over every verse once; later calls reuse it. */
const getVerseIndex = (): Promise<VerseIndex> => {
    indexPromise ??= (async () => {
        const verses: MatcherVerse[] = [];
        for (const { number } of quranData.surahs) {
            const surah = await loadSurah(number);
            surah?.verses.forEach(verse =>
                verses.push({ surahNumber: number, verseNumber: verse.number, arabicText: verse.arabicText }),
            );
        }
        return buildVerseIndex(verses);
    })().catch(error => {
        indexPromise = null;
        throw error;
    });
    return indexPromise;
};

export const prepareVerseIndex = () => getVerseIndex().then(() => undefined);

let soundIndexPromise: Promise<VerseIndex> | null = null;

/** The same over how every verse sounds (scripts/build_verse_sounds.py), for a model that hears sounds. */
const getSoundIndex = (): Promise<VerseIndex> => {
    soundIndexPromise ??= (async () => {
        const surahs = await readSounds<string[][]>(VERSE_SOUNDS_PATH);
        return buildVerseIndex(
            surahs.flatMap((verses, s) => verses.map((arabicText, v) => ({ surahNumber: s + 1, verseNumber: v + 1, arabicText }))),
            SOUNDS,
        );
    })().catch(error => {
        soundIndexPromise = null;
        throw error;
    });
    return soundIndexPromise;
};

/** Turns places among a verse's sounds into places among its letters, which is what the words are marked by. */
const toLetterRanges = async (index: VerseIndex, match: VerseMatch): Promise<VerseMatch> => {
    const surah = await loadSurah(match.surahNumber);
    const ranges = match.ranges.map(range => {
        const letters = toSkeleton(surah?.verses[range.verse - 1]?.arabicText ?? '').length;
        const scale = letters / Math.max(1, verseLength(index, match.surahNumber, range.verse));
        return { ...range, start: Math.round(range.start * scale), end: Math.round(range.end * scale) };
    });
    return { ...match, ranges };
};

export const matchTranscript = async ({ text, sounds }: Pick<Transcript, 'text' | 'sounds'>): Promise<VerseMatch[]> => {
    if (!sounds) return findVerses(await getVerseIndex(), text);
    const index = await getSoundIndex();
    return Promise.all(findVerses(index, text).map(match => toLetterRanges(index, match)));
};
