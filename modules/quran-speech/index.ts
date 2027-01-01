import { requireOptionalNativeModule } from 'expo';

/** Samples held natively, passed around by handle (see QuranSpeechModule.kt). */
export interface NativeSamples {
    handle: number;
    length: number;
    truncated: boolean;
}

interface QuranSpeechEvents {
    /** Token scores of the live session `id`, held as samples. */
    onHeard: NativeSamples & { id: number };
    onListeningError: { id: number; message: string };
}

interface QuranSpeechModule {
    /** This build has the Quick Settings tile (Android). */
    hasVerseTile?: boolean;
    startRecording(): Promise<void>;
    stopRecording(): Promise<NativeSamples>;
    cancelRecording(): void;
    decodeFile(uri: string, maxSeconds: number): Promise<NativeSamples>;
    putSamples(data: Float32Array): number;
    takeSamples(handle: number, out: Float32Array): void;
    releaseSamples(handle: number): void;
    play(handle: number): Promise<void>;
    loadModel(dir: string): Promise<void>;
    unloadModel(): Promise<void>;
    transcribe(handle: number): Promise<{ text: string; ms: number }>;
    /** The small model that hears sounds; missing on iOS and in the Android builds before it. */
    loadSoundModel?(path: string): Promise<void>;
    hearSounds?(handle: number): Promise<NativeSamples & { ms: number }>;
    startListening?(id: number): Promise<void>;
    stopListening?(): Promise<NativeSamples>;
    cancelListening?(): void;
    addListener<T extends keyof QuranSpeechEvents>(name: T, listener: (event: QuranSpeechEvents[T]) => void): { remove(): void };
    loadEmbedder(dir: string): Promise<void>;
    unloadEmbedder(): Promise<void>;
    embed(text: string): Promise<number[]>;
}

/** Android and iOS (see android/ and ios/); null on the web. */
export const QuranSpeech = requireOptionalNativeModule<QuranSpeechModule>('QuranSpeech');

/** Copies natively held samples into a Float32Array. */
export const takeSamples = (samples: NativeSamples): Float32Array => {
    const out = new Float32Array(samples.length);
    QuranSpeech!.takeSamples(samples.handle, out);
    return out;
};
