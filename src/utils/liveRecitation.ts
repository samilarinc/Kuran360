/**
 * Follows a recitation of several verses from the sounds the model hears: PhonemeAligner lays them over the words of
 * the reference (public/phonemes), and each of those is judged here. The app splits verses differently (see
 * getWordSegments), so its words are laid over the reference's by their consonant skeletons.
 */

import { AlignedWord, HeardSound, PhonemeAligner } from '@/utils/phonemeAligner';
import { toSkeleton } from '@/utils/verseMatcher';
import type { RecitationResult, WordStatus } from '@/utils/recitationCheck';

export interface SurahSounds {
    /** "Eûzü" and besmele: often read first, never judged. */
    intro: string[];
    verses: { words: string[]; sounds: string[] }[];
}

// The two texts write some long vowels differently (إبراهيم / إبرٰهـم)
const skeletonLength = (word: string) => toSkeleton(word).replace(/ي/g, '').length;

/** For every reference word, the displayed words it covers. */
export const mapReferenceWords = (reference: string[], displayed: string[]): number[][] => {
    const ranges: [number, number][] = [];
    let end = 0;
    for (const word of displayed) {
        const start = end;
        end += skeletonLength(word);
        ranges.push([start, end]);
    }
    let offset = 0;
    return reference.map(word => {
        const start = offset;
        offset += skeletonLength(word);
        const covered = ranges.flatMap(([from, to], i) => {
            const overlap = Math.min(to, offset) - Math.max(from, start);
            // At least half of the shorter word, so a one-letter spelling difference doesn't reach the neighbour
            return overlap > 0 && overlap * 2 >= Math.min(to - from, offset - start) ? [i] : [];
        });
        if (covered.length > 0) return covered;
        // Only vowel letters: it belongs to the word standing at its place
        const at = ranges.findIndex(([, to]) => to > start);
        return displayed.length > 0 ? [at < 0 ? displayed.length - 1 : at] : [];
    });
};

const SEVERITY: Record<WordStatus, number> = { ok: 0, unread: 1, missed: 2, wrong: 3 };

/** One wrong vowel costs 0.8. */
const WRONG_ERRORS = 0.7;
/** Sounds to hear past a word before it is called wrong or skipped: what follows can still change the reading. */
const SETTLE_SOUNDS = 5;
/** Words of "Eûzü". */
const ISTIADHA_WORDS = 5;

export class LiveRecitation {
    private aligner: PhonemeAligner;
    private wordMaps: Record<number, number[][]> = {};
    private readings = new Map<number, AlignedWord>();
    /** Verse and word (both from 1) of every aligned word; null for the introduction. */
    private places: ({ verse: number; word: number } | null)[];
    private firstIndex: Record<number, number> = {};
    /** Where the reciter is now. */
    current: { verse: number; word: number } | null = null;

    /** `displayed` holds the app's words of every verse from `fromVerse` to `toVerse`. */
    constructor(
        private fromVerse: number,
        private toVerse: number,
        reference: SurahSounds,
        private displayed: Record<number, string[]>,
    ) {
        const { intro } = reference;
        const sounds = [...intro];
        this.places = intro.map(() => null);
        for (let verse = fromVerse; verse <= toVerse; verse++) {
            const { words, sounds: forms } = reference.verses[verse - 1];
            this.firstIndex[verse] = sounds.length;
            forms.forEach((form, i) => {
                sounds.push(form);
                this.places.push({ verse, word: i + 1 });
            });
            this.wordMaps[verse] = mapReferenceWords(words, displayed[verse] ?? []);
        }
        this.aligner = new PhonemeAligner(sounds, [0, Math.min(ISTIADHA_WORDS, intro.length), intro.length]);
    }

    push(sounds: HeardSound[]) {
        this.aligner.push(sounds);
        const { words, current } = this.aligner.getWords();
        this.readings = words;
        this.current = current === null ? null : this.places[current];
    }

    /** The word's reading; mostly unheard ones count as skipped, a neighbour's sound may have landed on them. */
    private read(index: number): AlignedWord | undefined {
        const reading = this.readings.get(index);
        return reading && !reading.partial && reading.heard > reading.missing ? reading : undefined;
    }

    /** The last word of the passage was heard. */
    get completed(): boolean {
        return !!this.read(this.places.length - 1);
    }

    /** Verses with at least one word heard, plus the ones skipped before them. */
    get reachedVerses(): number[] {
        let last = 0;
        this.places.forEach((place, index) => {
            if (place && this.read(index)) last = place.verse;
        });
        return Array.from({ length: Math.max(0, last - this.fromVerse + 1) }, (_, i) => this.fromVerse + i);
    }

    /** The verse's displayed words; `final` counts what wasn't read as skipped. */
    getResult(verse: number, final: boolean): RecitationResult {
        const settledBefore = this.aligner.heardCount - (final ? 0 : SETTLE_SOUNDS);
        let passed = -1;
        this.readings.forEach((reading, index) => {
            if (index > passed && !reading.partial && reading.end < settledBefore) passed = index;
        });
        const statuses: (WordStatus | undefined)[] = [];
        this.wordMaps[verse].forEach((covered, i) => {
            const index = this.firstIndex[verse] + i;
            const reading = this.read(index);
            const status: WordStatus = !reading
                ? final || index < passed ? 'missed' : 'unread'
                : reading.errors >= WRONG_ERRORS && reading.end < settledBefore ? 'wrong' : 'ok';
            for (const at of covered) {
                const previous = statuses[at];
                if (!previous || SEVERITY[status] > SEVERITY[previous]) statuses[at] = status;
            }
        });
        const words = this.displayed[verse].map((text, i) => ({ text, status: statuses[i] ?? ('ok' as const) }));
        const read = words.filter(word => word.status === 'ok').length;
        return { words, accuracy: words.length ? read / words.length : 0, extraChars: 0 };
    }
}

/** Checks one verse recited from memory against the sounds that were heard. */
export const checkSounds = (reference: SurahSounds, verse: number, words: string[], sounds: HeardSound[]): RecitationResult => {
    const recitation = new LiveRecitation(verse, verse, reference, { [verse]: words });
    recitation.push(sounds);
    return recitation.getResult(verse, true);
};
