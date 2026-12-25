/**
 * Turns the events of the live recitation engine (public/workers/tilawa-worker.js) into the state of each displayed
 * word. The engine counts the words of its own reference text; the app splits verses differently (see
 * getWordSegments), so both are laid over each other by their consonant skeletons.
 */

import { toSkeleton } from '@/utils/verseMatcher';
import type { RecitationResult, WordStatus } from '@/utils/recitationCheck';

export interface EngineWordRef {
    surah: number;
    ayah: number;
    word: number;
}

export type LiveRecitationEvent =
    | {
        type: 'position';
        state: 'acquiring' | 'locked' | 'ambiguous' | 'lost';
        observed: { word: EngineWordRef; span: { start: EngineWordRef; end: EngineWordRef } }[];
        /** Words shown as read earlier that turned out to be read somewhere else. */
        withdrawn?: EngineWordRef[];
    }
    | {
        type: 'checker';
        id: string;
        state: 'suspected' | 'confirmed' | 'resolved' | 'uncertain';
        errorClass: string;
        location: EngineWordRef;
        /** A skipped word the reciter has read on past; may still be resolved if they go back. */
        due?: true;
    };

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

export class LiveRecitation {
    private heard = new Set<string>();
    private issues = new Map<string, { status: WordStatus; key: string }>();
    private wordMaps: Record<number, number[][]> = {};
    /** Where the reciter is now. */
    current: { verse: number; word: number } | null = null;

    /** `reference` and `displayed` hold the words of every verse from `fromVerse` to `toVerse`. */
    constructor(
        private surah: number,
        private fromVerse: number,
        private toVerse: number,
        private reference: Record<number, string[]>,
        private displayed: Record<number, string[]>,
    ) {
        for (let verse = fromVerse; verse <= toVerse; verse++) {
            this.wordMaps[verse] = mapReferenceWords(reference[verse] ?? [], displayed[verse] ?? []);
        }
    }

    apply(event: LiveRecitationEvent) {
        if (event.type === 'checker') {
            const { id, state, errorClass, location } = event;
            if (location.surah !== this.surah) return;
            if (state === 'confirmed' || event.due) {
                const skipped = errorClass === 'omitted_word' || errorClass === 'skipped_passage';
                this.issues.set(id, { status: skipped ? 'missed' : 'wrong', key: `${location.ayah}:${location.word}` });
            } else if (state !== 'suspected') {
                this.issues.delete(id);
            }
            return;
        }
        event.withdrawn?.forEach(({ ayah, word }) => this.heard.delete(`${ayah}:${word}`));
        const place = event.observed[0];
        if (event.state !== 'locked' || !place || place.word.surah !== this.surah) return;
        const { start } = place.span;
        const from = start.surah === this.surah ? start : { ayah: 1, word: 1 };
        for (let verse = Math.max(from.ayah, this.fromVerse); verse <= Math.min(place.word.ayah, this.toVerse); verse++) {
            const first = verse === from.ayah ? from.word : 1;
            const last = verse === place.word.ayah ? place.word.word : this.reference[verse].length;
            for (let word = first; word <= last; word++) this.heard.add(`${verse}:${word}`);
        }
        // Reading on past the passage leaves the place at its end
        if (place.word.ayah > this.toVerse) this.current = { verse: this.toVerse, word: this.reference[this.toVerse].length };
        else if (place.word.ayah >= this.fromVerse) this.current = { verse: place.word.ayah, word: place.word.word };
    }

    /** The last word of the passage was heard. */
    get completed(): boolean {
        return this.heard.has(`${this.toVerse}:${this.reference[this.toVerse]?.length}`);
    }

    /** Verses with at least one word heard, plus the ones skipped before them. */
    get reachedVerses(): number[] {
        const last = Math.max(0, ...Array.from(this.heard, key => Number(key.split(':')[0])));
        return Array.from({ length: Math.max(0, last - this.fromVerse + 1) }, (_, i) => this.fromVerse + i);
    }

    /** The verse's displayed words; `final` counts what wasn't read as skipped. */
    getResult(verse: number, final: boolean): RecitationResult {
        const issueOf = new Map<string, WordStatus>();
        for (const { key, status } of this.issues.values()) {
            if (issueOf.get(key) !== 'wrong') issueOf.set(key, status);
        }
        const statuses: (WordStatus | undefined)[] = [];
        this.wordMaps[verse].forEach((covered, i) => {
            const key = `${verse}:${i + 1}`;
            const passed = this.current !== null
                && (verse < this.current.verse || (verse === this.current.verse && i + 1 < this.current.word));
            const status = issueOf.get(key) ?? (this.heard.has(key) ? 'ok' : final || passed ? 'missed' : 'unread');
            for (const index of covered) {
                const previous = statuses[index];
                if (!previous || SEVERITY[status] > SEVERITY[previous]) statuses[index] = status;
            }
        });
        const words = this.displayed[verse].map((text, i) => ({ text, status: statuses[i] ?? ('ok' as const) }));
        const read = words.filter(word => word.status === 'ok').length;
        return { words, accuracy: words.length ? read / words.length : 0, extraChars: 0 };
    }
}
