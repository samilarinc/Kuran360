import { foldForSearch } from './searchFold';

// Sentence punctuation separates words; apostrophes and hyphens inside a word are dropped by foldForSearch
const SENTENCE_PUNCTUATION = /[.,;:!?"(){}[\]<>/\\|@#$%^&*_+=~]/g;
const SENTENCE_PUNCTUATION_CHAR = /[.,;:!?"(){}[\]<>/\\|@#$%^&*_+=~]/;

/** Folds text the way a query is folded: accents, Arabic vowel marks, case and Turkish dotted/dotless i ignored */
export const foldText = (text: string): string => foldForSearch(text.replace(SENTENCE_PUNCTUATION, ' '));

// Every keystroke searches the same verses again: their folded texts are kept (bounded) instead of folded anew
const FOLD_CACHE_LIMIT = 80_000;
const foldCache = new Map<string, string>();
const foldCached = (text: string): string => {
    let folded = foldCache.get(text);
    if (folded === undefined) {
        folded = foldText(text);
        if (foldCache.size >= FOLD_CACHE_LIMIT) foldCache.clear();
        foldCache.set(text, folded);
    }
    return folded;
};

export interface SearchQuery {
    /** The folded query, words joined by one space */
    phrase: string;
    words: string[];
}

/** The query prepared once for a whole search; null when nothing is left to look for */
export const prepareQuery = (query: string): SearchQuery | null => {
    const phrase = foldText(query);
    if (!phrase) return null;
    return { phrase, words: phrase.split(' ') };
};

// A text has few distinct characters: each is folded once, so a hit costs a lookup per character
// instead of a normalize and a chain of replaces (a common word hits thousands of verses)
const foldedChars = new Map<string, string>();
const foldChar = (c: string): string => {
    let folded = foldedChars.get(c);
    if (folded === undefined) {
        folded = /\s/.test(c) || SENTENCE_PUNCTUATION_CHAR.test(c) ? ' ' : foldForSearch(c);
        foldedChars.set(c, folded);
    }
    return folded;
};

/** The folded text with, for each folded character, the index it came from in the original */
const foldWithMap = (text: string) => {
    const out: string[] = [];
    const map: number[] = [];
    for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        const folded = foldChar(c);
        if (!folded) continue;
        if (folded === ' ') {
            if (out.length === 0 || out[out.length - 1] === ' ') continue;
        }
        for (const ch of folded) {
            out.push(ch);
            map.push(i);
        }
    }
    return { folded: out.join(''), map };
};

const editDistance = (a: string, b: string): number => {
    let previous = Array.from({ length: a.length + 1 }, (_, i) => i);
    for (let j = 1; j <= b.length; j += 1) {
        const current = [j];
        for (let i = 1; i <= a.length; i += 1) {
            current[i] = Math.min(current[i - 1] + 1, previous[i] + 1, previous[i - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        previous = current;
    }
    return previous[a.length];
};

/**
 * Where the query is in the text, as a range of the original text; null when it isn't there.
 * The whole phrase counts first; failing that, every word of the query anywhere in the text (the first one is shown).
 * With `fuzzy`, a stretch of the same length within 30% edits of the phrase counts too.
 */
export const findMatchRange = (text: string, query: SearchQuery, fuzzy = false): { start: number; end: number } | null => {
    if (!text) return null;
    // Most verses don't match: a cheap check on the folded text first, the index map only for hits
    const quick = foldCached(text);
    const phraseHit = quick.includes(query.phrase);
    const wordsHit = !phraseHit && query.words.length > 1 && query.words.every(word => quick.includes(word));
    const fuzzyOk = fuzzy && query.phrase.length >= 4;
    if (!phraseHit && !wordsHit && !fuzzyOk) return null;

    const { folded, map } = foldWithMap(text);
    const range = (from: number, length: number) => ({ start: map[from], end: map[from + length - 1] + 1 });

    const at = folded.indexOf(query.phrase);
    if (at >= 0) return range(at, query.phrase.length);
    if (wordsHit) {
        const first = folded.indexOf(query.words[0]);
        if (first >= 0) return range(first, query.words[0].length);
    }
    if (!fuzzyOk) return null;

    const length = query.phrase.length;
    const allowed = Math.floor(length * 0.3);
    let best: { index: number; distance: number } | null = null;
    for (let i = 0; i <= folded.length - length; i += 1) {
        const distance = editDistance(query.phrase, folded.slice(i, i + length));
        if (distance <= allowed && (!best || distance < best.distance)) {
            best = { index: i, distance };
            if (distance === 0) break;
        }
    }
    return best ? range(best.index, length) : null;
};
