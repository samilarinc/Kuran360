import { foldForSearch } from './searchFold';

// Sentence punctuation separates words; apostrophes and hyphens inside a word are dropped by foldForSearch
const SENTENCE_PUNCTUATION = /[.,;:!?"(){}[\]<>/\\|@#$%^&*_+=~]/g;
const SENTENCE_PUNCTUATION_CHAR = /[.,;:!?"(){}[\]<>/\\|@#$%^&*_+=~]/;

/** Folds text the way a query is folded: accents, Arabic vowel marks, case and Turkish dotted/dotless i ignored */
export const foldText = (text: string): string => foldForSearch(text.replace(SENTENCE_PUNCTUATION, ' '));

/*
 * Arabic is typed in the everyday spelling while the verses are Uthmani, which writes many long a's as a small
 * "dagger" alef, alone or beside a silent waw or ya (الصلٰوة), some of which everyday spelling leaves out (الرحمٰن) and some
 * not (السمٰوٰت). So for an Arabic query the text keeps the dagger alef, and the query is matched as a pattern in which
 * it is optional and a typed alef also stands for it.
 */
const ARABIC_LETTER = /[\u0621-\u064A\u0671-\u06D3]/;
const DAGGER = '\u0670';
const foldArabic = (text: string): string => foldForSearch(text, true).replace(/ة/g, 'ه');
const TYPED_ALEF = `(?:ءا|[وي]${DAGGER}|${DAGGER}[وي]|[ا${DAGGER}])`;

const arabicPattern = (phrase: string): RegExp =>
    new RegExp(Array.from(phrase, c => (c === 'ا' ? TYPED_ALEF : c.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&'))).join(`${DAGGER}?`));

// Every keystroke searches the same verses again: their folded texts are kept (bounded) instead of folded anew
const FOLD_CACHE_LIMIT = 80_000;
const foldCache = new Map<string, string>();
const foldCached = (text: string, arabic: boolean): string => {
    const key = arabic ? `${DAGGER}${text}` : text;
    let folded = foldCache.get(key);
    if (folded === undefined) {
        const spaced = text.replace(SENTENCE_PUNCTUATION, ' ');
        folded = arabic ? foldArabic(spaced) : foldForSearch(spaced);
        if (foldCache.size >= FOLD_CACHE_LIMIT) foldCache.clear();
        foldCache.set(key, folded);
    }
    return folded;
};

export interface SearchQuery {
    /** The folded query, words joined by one space */
    phrase: string;
    words: string[];
    /** Set for an Arabic query: the phrase and each word as patterns over the Arabic folding */
    arabic?: { phrase: RegExp; words: RegExp[] };
}

/** The query prepared once for a whole search; null when nothing is left to look for */
export const prepareQuery = (query: string): SearchQuery | null => {
    const arabic = ARABIC_LETTER.test(query);
    const phrase = arabic ? foldText(query).replace(/ة/g, 'ه') : foldText(query);
    if (!phrase) return null;
    const words = phrase.split(' ');
    return { phrase, words, ...(arabic && { arabic: { phrase: arabicPattern(phrase), words: words.map(arabicPattern) } }) };
};

// A text has few distinct characters: each is folded once, so a hit costs a lookup per character
// instead of a normalize and a chain of replaces (a common word hits thousands of verses)
const foldedChars = new Map<string, string>();
const foldedArabicChars = new Map<string, string>();
const foldChar = (c: string, arabic: boolean): string => {
    const cache = arabic ? foldedArabicChars : foldedChars;
    let folded = cache.get(c);
    if (folded === undefined) {
        folded = /\s/.test(c) || SENTENCE_PUNCTUATION_CHAR.test(c) ? ' ' : (arabic ? foldArabic(c) : foldForSearch(c));
        cache.set(c, folded);
    }
    return folded;
};

/** The folded text with, for each folded character, the index it came from in the original */
const foldWithMap = (text: string, arabic: boolean) => {
    const out: string[] = [];
    const map: number[] = [];
    for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        const folded = foldChar(c, arabic);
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

/** Where a query word or phrase is in folded text: its index and length, or null */
const locate = (folded: string, term: string, pattern: RegExp | undefined) => {
    if (pattern) {
        const hit = pattern.exec(folded);
        return hit ? { index: hit.index, length: hit[0].length } : null;
    }
    const index = folded.indexOf(term);
    return index >= 0 ? { index, length: term.length } : null;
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
    const arabic = !!query.arabic;
    // Most verses don't match: a cheap check on the folded text first, the index map only for hits
    const quick = foldCached(text, arabic);
    const phraseHit = !!locate(quick, query.phrase, query.arabic?.phrase);
    const wordsHit = !phraseHit && query.words.length > 1
        && query.words.every((word, i) => !!locate(quick, word, query.arabic?.words[i]));
    const fuzzyOk = fuzzy && query.phrase.length >= 4;
    if (!phraseHit && !wordsHit && !fuzzyOk) return null;

    let { folded, map } = foldWithMap(text, arabic);
    const range = (from: number, length: number) => ({ start: map[from], end: map[from + length - 1] + 1 });

    const at = locate(folded, query.phrase, query.arabic?.phrase);
    if (at) return range(at.index, at.length);
    if (wordsHit) {
        const first = locate(folded, query.words[0], query.arabic?.words[0]);
        if (first) return range(first.index, first.length);
    }
    if (!fuzzyOk) return null;

    if (arabic) {
        // Near spellings are compared without the dagger alef, which would count as an edit
        map = map.filter((_, i) => folded[i] !== DAGGER);
        folded = folded.split(DAGGER).join('');
    }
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

const EXCERPT_LENGTH = 190;
// A text only a little longer than an excerpt is shown whole
const EXCERPT_SLACK = 40;

/** A long text cut at word boundaries around the match, with the match's place in the cut text */
export const excerptAround = (text: string, { start, end }: { start: number; end: number }) => {
    if (text.length <= EXCERPT_LENGTH + EXCERPT_SLACK) return { text, start, end };
    const to = Math.min(text.length, Math.max(end, start - EXCERPT_LENGTH / 2 + EXCERPT_LENGTH, EXCERPT_LENGTH));
    const from = Math.min(start, Math.max(0, to - EXCERPT_LENGTH));
    // No space on the way to the match: the cut stays at the match itself
    const spaceAfterFrom = from === 0 ? -1 : text.indexOf(' ', from);
    const cutStart = from === 0 ? 0 : spaceAfterFrom >= 0 && spaceAfterFrom < start ? spaceAfterFrom + 1 : from;
    const spaceBeforeTo = text.lastIndexOf(' ', to);
    const cutEnd = to === text.length ? to : spaceBeforeTo >= end ? spaceBeforeTo : to;
    const lead = cutStart > 0 ? '…' : '';
    const shift = lead.length - cutStart;
    return {
        text: `${lead}${text.slice(cutStart, cutEnd)}${cutEnd < text.length ? '…' : ''}`,
        start: start + shift,
        end: end + shift,
    };
};
