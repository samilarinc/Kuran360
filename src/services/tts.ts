import { Platform } from 'react-native';
import { splitIntoChunks, SpeechLanguage, SPEECH_LOCALES } from '@/utils/speechText';

/*
 * Text to speech for reading the translation and the tafsir aloud. The web uses the browser's Web Speech API.
 * Native has no engine yet; one only has to implement speakChunk/cancel below.
 */

interface SpeakCallbacks {
    /** A new text of the list starts (its index) */
    onItem?: (index: number) => void;
    /** The whole list was read to its end (not called after stopSpeaking) */
    onEnd?: () => void;
}

interface Engine {
    speakChunk: (text: string, language: SpeechLanguage, done: () => void) => void;
    cancel: () => void;
}

const synth = (): SpeechSynthesis | null =>
    Platform.OS === 'web' && typeof globalThis !== 'undefined' && 'speechSynthesis' in globalThis
        ? (globalThis as any).speechSynthesis as SpeechSynthesis
        : null;

const pickVoice = (language: SpeechLanguage): SpeechSynthesisVoice | undefined => {
    const voices = synth()?.getVoices() ?? [];
    const locale = SPEECH_LOCALES[language].toLowerCase();
    const matching = voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith(language));
    return matching.find(v => v.lang.toLowerCase().replace('_', '-') === locale && v.localService)
        ?? matching.find(v => v.lang.toLowerCase().replace('_', '-') === locale)
        ?? matching[0];
};

// Chrome drops the end event of an utterance that was garbage collected, so the current one is kept here
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only held so it is not collected
let currentUtterance: SpeechSynthesisUtterance | null = null;

const webEngine: Engine = {
    speakChunk: (text, language, done) => {
        const speech = synth();
        if (!speech) return done();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = SPEECH_LOCALES[language];
        const voice = pickVoice(language);
        if (voice) utterance.voice = voice;
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            done();
        };
        utterance.onend = finish;
        // A chunk that fails is skipped; cancel() also ends as an error, which the session check below ignores
        utterance.onerror = finish;
        currentUtterance = utterance;
        speech.speak(utterance);
    },
    cancel: () => {
        currentUtterance = null;
        synth()?.cancel();
    },
};

const engine: Engine | null = synth() ? webEngine : null;

// The device voices read Turkish too poorly to offer, so the listen buttons stay hidden until there is a better voice
const READ_ALOUD_ENABLED = false;

/** Whether reading aloud is offered and works on this device */
export const isTtsAvailable = (): boolean => READ_ALOUD_ENABLED && engine !== null;

// Each speakTexts call is a session; stopping or starting another one makes the old one's callbacks no-ops
let session = 0;
let speaking = false;
const listeners = new Set<(speaking: boolean) => void>();

const setSpeaking = (value: boolean) => {
    if (speaking === value) return;
    speaking = value;
    listeners.forEach(listener => listener(value));
};

/** Whether something is being read aloud right now; the listener is told when that changes */
export const isSpeaking = () => speaking;
export const onSpeakingChange = (listener: (speaking: boolean) => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** Stops reading aloud; safe to call when nothing is read */
export const stopSpeaking = () => {
    session++;
    engine?.cancel();
    setSpeaking(false);
};

/**
 * Reads the texts aloud one after another in `language`, each split into chunks short enough for the engine.
 * Anything read before is stopped first.
 */
export const speakTexts = (texts: string[], language: SpeechLanguage, { onItem, onEnd }: SpeakCallbacks = {}) => {
    stopSpeaking();
    if (!engine) return;
    const id = session;
    const queue = texts.flatMap((text, index) => splitIntoChunks(text).map(chunk => ({ index, chunk })));
    let position = 0;
    const next = () => {
        if (id !== session) return;
        if (position >= queue.length) {
            session++;
            setSpeaking(false);
            onEnd?.();
            return;
        }
        const item = queue[position];
        if (position === 0 || queue[position - 1].index !== item.index) onItem?.(item.index);
        position++;
        engine.speakChunk(item.chunk, language, next);
    };
    setSpeaking(true);
    next();
};
