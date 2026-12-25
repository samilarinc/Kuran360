/**
 * Lays the sounds heard by the live recitation model (public/workers/muaalem-worker.js) over the words being recited.
 *
 * The passage is a chain of words, each with every way it can sound (joined, stopped on, started from; see
 * scripts/build_phonemes.py). A Viterbi search over it finds the cheapest reading that explains what was heard:
 * wrong, missing and extra sounds cost something, and so do jumps to the start of another word, which cover
 * repeated and skipped passages. The path is traced back after every batch, so earlier words are corrected by what
 * follows them; only what lies further back than the window is settled for good.
 */

/** A sound the model heard; `scores` holds the log probability of every sound around that moment, by id. */
export interface HeardSound {
    id: number;
    scores: ArrayLike<number>;
}

export interface AlignedWord {
    /** Cost of the sounds that differ from the closest way of reading the word. */
    errors: number;
    /** Sounds of the word that were heard as they should be. */
    matched: number;
    /** Sounds heard at its place, right or wrong; none means the word was left out. */
    heard: number;
    /** Sounds of the word that weren't heard. */
    missing: number;
    /** Index of the heard sound the word ended on. */
    end: number;
    /** The reader left before the word's end. */
    partial: boolean;
}

/** The model's own sound ids (its vocab.json). */
const SOUNDS = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهويا';
const SOUND_IDS: Record<string, number> = {
    ...Object.fromEntries(Array.from(SOUNDS, (sound, i) => [sound, i + 2])),
    'ۦ': 31, 'ۥ': 32, 'َ': 33, 'ُ': 34, 'ِ': 35, '۪': 36, 'ـ': 37, 'ٲ': 38, 'ڇ': 39, 'ں': 40, '۾': 41, 'ۜ': 42, 'ؙ': 43,
};
const SOUND_COUNT = 44;
const idsOf = (sounds: string) => Array.from(sounds).map(sound => SOUND_IDS[sound]);

/** Length, echo and pause signs: tajweed, which isn't judged. */
const LIGHT = new Set(idsOf('اۦۥ۪ـٲڇؙۜ'));
/** A nun or mim blends into what follows depending on how it is joined. */
const NASAL = new Set(idsOf('نںم۾'));
/** A short vowel and its long counterpart. */
const SAME_VOWEL = [idsOf('َا'), idsOf('ُۥ'), idsOf('ِۦ')];
/** Letters told apart only by where they are formed, which an accent blurs: one of them doesn't make a word wrong. */
const NEAR = ['حه', 'حخ', 'خه', 'عء', 'ثس', 'صس', 'ثص', 'ذز', 'ظز', 'ذظ', 'ضد', 'ضظ', 'ضز', 'ذد', 'طت', 'قك'].map(idsOf);
/** Throat sounds an accent leaves out. */
const WEAK = new Set(idsOf('ءعه'));

const LIGHT_COST = 0.15;
const NEAR_COST = 0.3;
const INSERT_COST = 0.8;
const DELETE_COST = 1;
/** A repeated or skipped passage; a shorter gap is cheaper as missing sounds. */
const JUMP_COST = 5;
/** Leaving a word unfinished to go back costs a little more than doing it between words. */
const MID_WORD_JUMP_COST = 1;
/** Sounds before the passage starts and after it ends belong to nothing. */
const OUTSIDE_COST = 0.45;
/** An expected sound this much less likely than the heard one (natural log) counts as a full error. */
const FULL_ERROR_LOG_RATIO = 8;
/** Below this the model barely chose between the two sounds. */
const FREE_LOG_RATIO = 2;

/** How many heard sounds stay open to correction: about half a minute. */
const WINDOW = 320;

const MATCH = 0;
const INSERT = 1;
const DELETE = 2;
const ENTER = 3;
const JUMP = 4;
const START = 5;
const STAY_OUTSIDE = 6;

const mapSound = (sound: string) => SOUND_IDS[sound === 'ۢ' ? 'م' : sound];

export class PhonemeAligner {
    /** Per state: the sound it consumes, its word, whether it begins or ends one of the word's forms. */
    private sound: Int16Array;
    private word: Int32Array;
    private first: Uint8Array;
    private last: Uint8Array;
    /** Per state: nothing but length and echo signs is left of the form. */
    private complete: Uint8Array;
    /** Index of the first state of every word. */
    private wordStart: number[] = [];
    private cost: Float64Array;
    private outside = 0;
    /** One column of steps per heard sound in the window, and the state each jump of that column came from. */
    private steps: Uint8Array[] = [];
    private jumpFrom: number[] = [];
    /** Best final state of the previous word, per word, for words entered in that column. */
    private entries: Int32Array[] = [];
    private heard: HeardSound[] = [];
    /** Sounds that left the window. */
    private settledCount = 0;
    private settled = new Map<number, AlignedWord>();

    /** `words` holds the sounds of every word, its forms separated by '|'; the reading may start at `entry` for free. */
    constructor(words: string[], private entry: number[] = [0]) {
        const sound: number[] = [];
        const word: number[] = [];
        const first: number[] = [];
        const last: number[] = [];
        const complete: number[] = [];
        words.forEach((forms, w) => {
            this.wordStart.push(sound.length);
            for (const form of forms.split('|')) {
                const ids = Array.from(form).map(mapSound);
                ids.forEach((id, i) => {
                    sound.push(id);
                    word.push(w);
                    first.push(i === 0 ? 1 : 0);
                    last.push(i === ids.length - 1 ? 1 : 0);
                    complete.push(ids.slice(i + 1).every(rest => LIGHT.has(rest)) ? 1 : 0);
                });
            }
        });
        this.wordStart.push(sound.length);
        this.sound = Int16Array.from(sound);
        this.word = Int32Array.from(word);
        this.first = Uint8Array.from(first);
        this.last = Uint8Array.from(last);
        this.complete = Uint8Array.from(complete);
        this.cost = new Float64Array(sound.length).fill(Infinity);
    }

    get heardCount(): number {
        return this.settledCount + this.heard.length;
    }

    private substitution(expected: number, sound: HeardSound): number {
        if (expected === sound.id) return 0;
        if (NASAL.has(expected) && NASAL.has(sound.id)) return LIGHT_COST;
        if (SAME_VOWEL.some(pair => pair.includes(expected) && pair.includes(sound.id))) return LIGHT_COST;
        const ratio = sound.scores[sound.id] - sound.scores[expected];
        const certainty = Math.min(1, Math.max(0, (ratio - FREE_LOG_RATIO) / (FULL_ERROR_LOG_RATIO - FREE_LOG_RATIO)));
        const near = NEAR.some(pair => pair.includes(expected) && pair.includes(sound.id));
        return Math.max(LIGHT_COST, near ? certainty * NEAR_COST : certainty);
    }

    private deletion(state: number, previousSound: number): number {
        const id = this.sound[state];
        // Two equal sounds in a row across words are heard as one
        if (LIGHT.has(id) || id === previousSound) return LIGHT_COST;
        // Not at the start: a wrong ending of the word before would pass for this one's opening vowel
        return WEAK.has(id) && !this.first[state] ? NEAR_COST : DELETE_COST;
    }

    push(sounds: HeardSound[]) {
        for (const sound of sounds) {
            const previous = this.heard[this.heard.length - 1];
            if (previous?.id === sound.id) continue;
            this.step(sound);
        }
        if (this.heard.length > WINDOW) this.settle();
    }

    private step(heard: HeardSound) {
        const { cost, sound, first, last } = this;
        const costs = Array.from({ length: SOUND_COUNT }, (_, id) => this.substitution(id, heard));
        const states = sound.length;
        const next = new Float64Array(states);
        const steps = new Uint8Array(states);
        const entries = new Int32Array(this.wordStart.length - 1).fill(-1);
        const insert = LIGHT.has(heard.id) ? LIGHT_COST : INSERT_COST;

        let jump = Infinity;
        let jumpFrom = -1;
        for (let i = 0; i < states; i++) {
            const leaving = cost[i] + JUMP_COST + (last[i] ? 0 : MID_WORD_JUMP_COST);
            if (leaving < jump) {
                jump = leaving;
                jumpFrom = i;
            }
        }
        const start = this.heardCount === 0 ? 0 : this.outside;
        const after = this.outside + OUTSIDE_COST;

        /** Cheapest way out of the previous word, before and after this sound. */
        let endBefore = Infinity;
        let endBeforeState = -1;
        for (let w = 0; w < this.wordStart.length - 1; w++) {
            const from = this.wordStart[w];
            const to = this.wordStart[w + 1];
            const opening = this.entry.includes(w) ? start : start + JUMP_COST;
            let endAfter = Infinity;
            let endAfterState = -1;
            if (w > 0) {
                for (let i = this.wordStart[w - 1]; i < from; i++) {
                    if (last[i] && next[i] < endAfter) {
                        endAfter = next[i];
                        endAfterState = i;
                    }
                }
            }
            for (let i = from; i < to; i++) {
                const substitution = costs[sound[i]];
                let best: number;
                let step: number;
                if (first[i]) {
                    best = endBefore + substitution;
                    step = ENTER;
                    if (jump + substitution < best) {
                        best = jump + substitution;
                        step = JUMP;
                    }
                    if (opening + substitution < best) {
                        best = opening + substitution;
                        step = START;
                    }
                } else {
                    best = cost[i - 1] + substitution;
                    step = MATCH;
                }
                if (cost[i] + insert < best) {
                    best = cost[i] + insert;
                    step = INSERT;
                }
                const before = first[i] ? endAfter : next[i - 1];
                const beforeState = first[i] ? endAfterState : i - 1;
                if (beforeState >= 0) {
                    const missing = before + this.deletion(i, sound[beforeState]);
                    if (missing < best) {
                        best = missing;
                        step = DELETE;
                    }
                }
                next[i] = best;
                steps[i] = step;
            }
            // Entered from the old column (ENTER) or the new one (DELETE): both ends are kept, side by side
            const base = w > 0 ? this.wordStart[w - 1] : 0;
            entries[w] = Math.max(0, endAfterState - base) << 16 | Math.max(0, endBeforeState - base);
            endBefore = Infinity;
            endBeforeState = -1;
            for (let i = from; i < to; i++) {
                if (last[i] && cost[i] < endBefore) {
                    endBefore = cost[i];
                    endBeforeState = i;
                }
            }
        }
        // Reading on past the last word
        const finalWord = this.wordStart.length - 2;
        for (let i = this.wordStart[finalWord]; i < states; i++) {
            if (last[i] && cost[i] + OUTSIDE_COST < next[i]) {
                next[i] = cost[i] + OUTSIDE_COST;
                steps[i] = STAY_OUTSIDE;
            }
        }
        this.outside = after;
        this.cost = next;
        this.steps.push(steps);
        this.jumpFrom.push(jumpFrom);
        this.entries.push(entries);
        this.heard.push(heard);
    }

    /** Walks back from the cheapest state: every word's latest reading in the window. */
    private trace(): { words: Map<number, AlignedWord>; starts: { word: number; column: number }[] } {
        const words = new Map<number, AlignedWord>();
        const starts: { word: number; column: number }[] = [];
        let state = 0;
        for (let i = 1; i < this.cost.length; i++) {
            // Forms share their beginnings: between equals, the one that is complete
            if (this.cost[i] < this.cost[state] || (this.cost[i] === this.cost[state] && this.complete[i] > this.complete[state])) state = i;
        }
        let column = this.heard.length - 1;
        // Nothing of the passage was heard yet
        if (column < 0 || this.cost[state] >= this.outside) return { words, starts };

        let current: AlignedWord | null = null;
        const open = (at: number) => {
            current = { errors: 0, matched: 0, heard: 0, missing: 0, end: this.settledCount + column, partial: !this.complete[at] };
        };
        const close = (at: number) => {
            const word = this.word[at];
            const later = words.get(word);
            // The last complete reading counts: whoever goes back corrects themselves
            if (current && (!later || (later.partial && !current.partial))) words.set(word, current);
            starts.push({ word, column });
        };
        open(state);
        while (column >= 0) {
            const word = this.word[state];
            const step = this.steps[column][state];
            const reading: AlignedWord = current!;
            if (step === INSERT) {
                reading.errors += LIGHT.has(this.heard[column].id) ? 0 : INSERT_COST;
                column--;
                continue;
            }
            if (step === STAY_OUTSIDE) {
                column--;
                reading.end = this.settledCount + column;
                continue;
            }
            if (step === DELETE) {
                const entry = this.entries[column][word] >>> 16;
                const from = this.first[state] ? this.wordStart[word - 1] + entry : state - 1;
                const missing = this.deletion(state, this.sound[from]);
                if (missing > LIGHT_COST) {
                    reading.errors += missing;
                    reading.missing++;
                }
                if (this.first[state]) {
                    close(state);
                    open(from);
                }
                state = from;
                continue;
            }
            const wrong = this.substitution(this.sound[state], this.heard[column]);
            if (wrong > LIGHT_COST) reading.errors += wrong;
            else if (!LIGHT.has(this.sound[state])) reading.matched++;
            reading.heard++;
            if (step === MATCH) {
                state--;
                column--;
                continue;
            }
            close(state);
            if (step === START) return { words, starts };
            const from: number = step === JUMP
                ? this.jumpFrom[column]
                : this.wordStart[word - 1] + (this.entries[column][word] & 0xffff);
            column--;
            if (column < 0) return { words, starts };
            state = from;
            open(state);
        }
        return { words, starts };
    }

    /** Settles the older half of the window. */
    private settle() {
        const { words, starts } = this.trace();
        const cut = starts.find(({ column }) => column <= WINDOW / 2)?.column ?? Math.floor(WINDOW / 2);
        const limit = this.settledCount + cut;
        words.forEach((word, index) => {
            if (word.end < limit) this.keep(this.settled, index, word);
        });
        this.steps.splice(0, cut);
        this.jumpFrom.splice(0, cut);
        this.entries.splice(0, cut);
        this.heard.splice(0, cut);
        this.settledCount = limit;
    }

    private keep(into: Map<number, AlignedWord>, index: number, word: AlignedWord) {
        const earlier = into.get(index);
        if (!earlier || !word.partial || earlier.partial) into.set(index, word);
    }

    /** Every word read so far, by its index, and the one being read now. */
    getWords(): { words: Map<number, AlignedWord>; current: number | null } {
        const { words, starts } = this.trace();
        const all = new Map(this.settled);
        words.forEach((word, index) => this.keep(all, index, word));
        return { words: all, current: starts[0]?.word ?? null };
    }
}
