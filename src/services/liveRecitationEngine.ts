import { Platform } from 'react-native';
import { startNativeListening } from '@/services/nativeSoundModel';
import { readSounds, SURAH_SOUNDS_PATH, VerseModel } from '@/services/verseModels';
import type { SurahSounds } from '@/utils/liveRecitation';
import type { HeardSound } from '@/utils/phonemeAligner';

/**
 * Live recitation following: streams the microphone to the Quran Muaalem model in public/workers/muaalem-worker.js
 * (web only), or to the verse finder's model when the picked one hears sounds. Both write down the sounds they hear.
 * The engine stays loaded across screen visits.
 */

export const LIVE_MODEL_MB = 122;
const isWeb = Platform.OS === 'web';

/** `soundModel` is the picked speech model if it hears sounds: phones follow with that one only. */
export const isLiveRecitationSupported = (soundModel: VerseModel | null) => isWeb || !!soundModel;

const MODEL_CACHE = 'muaalem-v1';
/** The model and its audio front end. */
const MODEL_FILE_COUNT = 2;
/** Samples sent to the worker at once: about a tenth of a second. */
const CHUNK_SAMPLES = 4800;

const g = globalThis as any;

const MIC_WORKLET = `registerProcessor('mic-tap', class extends AudioWorkletProcessor {
    process([input]) { if (input && input[0]) this.port.postMessage(input[0].slice(0)); return true; }
});`;

export const isLiveModelDownloaded = async (): Promise<boolean> => {
    if (!isWeb || !g.caches) return false;
    try {
        const cache = await g.caches.open(MODEL_CACHE);
        return (await cache.keys()).length >= MODEL_FILE_COUNT;
    } catch {
        // Storage refused, as in some private windows
        return false;
    }
};

interface Listener {
    onSounds: (sounds: HeardSound[]) => void;
    onError: (error: Error) => void;
}

// The CDN keeps workers for hours: raise the versions with every change
const LIVE_WORKER = '/workers/muaalem-worker.js?v=2';
/** The worker of the verse finder's model that hears sounds. */
export const SOUND_WORKER = '/workers/sound-model-worker.js?v=1';

let worker: any = null;
let workerUrl = '';
let sessionId = 0;
let listener: Listener | null = null;
let ended: (() => void) | null = null;
let loading: { resolve: () => void; reject: (error: Error) => void; onProgress: (fraction: number) => void } | null = null;

const fail = (error: Error) => {
    // A broken engine is started afresh next time
    worker?.terminate();
    worker = null;
    loading?.reject(error);
    loading = null;
    listener?.onError(error);
    listener = null;
    ended?.();
    ended = null;
};

/** `model` is a speech model that hears sounds, or null for the live following's own one. */
const getWorker = (model: VerseModel | null) => {
    const url = model ? SOUND_WORKER : LIVE_WORKER;
    if (worker && workerUrl === url) return worker;
    worker?.terminate();
    workerUrl = url;
    worker = model ? new g.Worker(url, { type: 'module' }) : new g.Worker(url);
    worker.onerror = (event: any) => fail(new Error(event?.message || 'Worker error'));
    worker.onmessage = ({ data }: any) => {
        if (data.type === 'progress') loading?.onProgress(data.fraction);
        else if (data.type === 'ready') {
            loading?.resolve();
            loading = null;
        } else if (data.type === 'error') fail(new Error(data.message));
        // Messages of a session that was cancelled are dropped
        else if (data.id !== sessionId) return;
        else if (data.type === 'sounds') listener?.onSounds(data.sounds);
        else if (data.type === 'ended') {
            ended?.();
            ended = null;
        }
    };
    return worker;
};

/** Downloads (first time) and starts the live following's own model. */
export const loadLiveEngine = (onProgress: (fraction: number) => void): Promise<void> =>
    new Promise((resolve, reject) => {
        loading = { resolve, reject, onProgress };
        getWorker(null).postMessage({ type: 'load' });
    });

export interface LiveSession {
    /** Stops the microphone and resolves once everything said has been judged. */
    stop: () => Promise<void>;
    cancel: () => void;
}

const openMicrophone = async (onAudio: (samples: Float32Array, sampleRate: number) => void): Promise<() => void> => {
    // Created before anything is awaited: Safari only lets a tap start audio
    const context = new g.AudioContext();
    let stream: any = null;
    const close = () => {
        stream?.getTracks().forEach((track: any) => track.stop());
        context.close().catch(() => { });
    };
    try {
        context.resume();
        stream = await g.navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        const url = g.URL.createObjectURL(new g.Blob([MIC_WORKLET], { type: 'application/javascript' }));
        await context.audioWorklet.addModule(url);
        g.URL.revokeObjectURL(url);
    } catch (error) {
        close();
        throw error;
    }
    const tap = new g.AudioWorkletNode(context, 'mic-tap');
    let chunk = new Float32Array(CHUNK_SAMPLES);
    let filled = 0;
    const flush = () => {
        if (filled > 0) onAudio(chunk.slice(0, filled), context.sampleRate);
        filled = 0;
    };
    tap.port.onmessage = ({ data }: { data: Float32Array }) => {
        if (filled + data.length > CHUNK_SAMPLES) flush();
        chunk.set(data, filled);
        filled += data.length;
    };
    context.createMediaStreamSource(stream).connect(tap);
    // A node that leads nowhere isn't run; it outputs silence
    tap.connect(context.destination);
    return () => {
        tap.port.onmessage = null;
        flush();
        close();
    };
};

/** How the surah's words sound (scripts/build_phonemes.py). */
export const loadSurahSounds = async (surah: number): Promise<SurahSounds> =>
    isWeb ? readSounds(`/phonemes/${surah}.json`) : (await readSounds<SurahSounds[]>(SURAH_SOUNDS_PATH))[surah - 1];

/** Starts listening; rejects if the microphone can't be opened. */
export const startLiveSession = async (callbacks: Listener, model: VerseModel | null = null): Promise<LiveSession> => {
    if (!isWeb) return startNativeListening(model!, callbacks);
    const id = ++sessionId;
    const send = (message: object, transfer?: any[]) => {
        if (id === sessionId) worker?.postMessage({ ...message, id }, transfer);
    };
    const closeMicrophone = await openMicrophone((samples, sampleRate) => send({ type: 'audio', samples, sampleRate }, [samples.buffer]));
    listener = callbacks;
    getWorker(model);
    send({ type: 'start', files: model?.files });
    return {
        stop: () => {
            closeMicrophone();
            if (!worker || id !== sessionId) return Promise.resolve();
            return new Promise<void>(resolve => {
                ended = resolve;
                send({ type: 'end' });
            }).then(() => { listener = null; });
        },
        cancel: () => {
            closeMicrophone();
            if (id !== sessionId) return;
            send({ type: 'cancel' });
            sessionId++;
            listener = null;
        },
    };
};
