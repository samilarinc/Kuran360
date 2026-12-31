import type { HeardSound } from '@/utils/phonemeAligner';

/**
 * Turns the small speech model's token scores into sounds, for the native module (modules/quran-speech), which runs
 * the model only. The browser does the same in public/workers/sound-model-core.js: keep the two in step.
 */

/** The live recitation model's sounds in the order of their ids, from 2. */
const SOUNDS = Array.from('ءبتثجحخدذرزسشصضطظعغفقكلمنهوياۦۥَُِ۪ـٲڇں۾ؙۜ');
const FIRST_SOUND = 2;
const SOUND_COUNT = 44;

/** Every token's sounds as ids of the live recitation model; empty for the blank. `text` is the model's tokens.txt. */
export const parseSoundTokens = (text: string): number[][] => {
    const tokens: number[][] = [];
    for (const line of text.split('\n')) {
        const at = line.lastIndexOf(' ');
        if (at <= 0) continue;
        const token = line.slice(0, at);
        const ids = token.startsWith('<') ? [] : Array.from(token, sound => SOUNDS.indexOf(sound) + FIRST_SOUND);
        // A sound written twice is a long one; lengths aren't judged
        tokens[Number(line.slice(at + 1))] = ids.filter((id, i) => id >= FIRST_SOUND && id !== ids[i - 1]);
    }
    return tokens;
};

export const soundsToText = (sounds: HeardSound[]): string => sounds.map(({ id }) => SOUNDS[id - FIRST_SOUND]).join('');

/** Greedy CTC over one recitation: a token lasts until another one or a blank. */
export class SoundDecoder {
    /** The token being heard, with the best score every token reached meanwhile. */
    private open: { token: number; scores: Float32Array } | null = null;
    private lastSound = 0;

    constructor(private readonly tokens: number[][]) { }

    /** Takes rows of every token's score and returns the sounds that ended in them. */
    push(data: Float32Array): HeardSound[] {
        const size = this.tokens.length;
        const sounds: HeardSound[] = [];
        for (let offset = 0; offset < data.length; offset += size) {
            const row = data.subarray(offset, offset + size);
            let best = 0;
            for (let i = 1; i < size; i++) if (row[i] > row[best]) best = i;
            if (this.open && this.open.token !== best) sounds.push(...this.end());
            if (this.tokens[best].length === 0) continue;
            this.open ??= { token: best, scores: new Float32Array(size).fill(-Infinity) };
            const { scores } = this.open;
            for (let i = 0; i < size; i++) scores[i] = Math.max(scores[i], row[i]);
        }
        return sounds;
    }

    /** The sounds of the token still being heard. */
    end(): HeardSound[] {
        if (!this.open) return [];
        const { token, scores } = this.open;
        this.open = null;
        const sounds: HeardSound[] = [];
        this.tokens[token].forEach((id, place) => {
            if (id === this.lastSound) return;
            this.lastSound = id;
            // How likely every other sound was here: the best token that has it at this place
            const alternatives = new Float32Array(SOUND_COUNT).fill(-Infinity);
            this.tokens.forEach((ids, other) => {
                const sound = ids[Math.min(place, ids.length - 1)];
                if (sound) alternatives[sound] = Math.max(alternatives[sound], scores[other]);
            });
            sounds.push({ id, scores: alternatives });
        });
        return sounds;
    }
}
