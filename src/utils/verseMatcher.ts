/**
 * Finds which verses a recited passage comes from, given a speech-to-text transcript.
 *
 * The transcript is in plain (imla'i) spelling while the stored text is Uthmani, and the
 * speech model makes small mistakes, so both sides are reduced to a consonant skeleton
 * (no harakat, Quranic marks, alefs or hamzas) and compared with a fuzzy search over the
 * whole Quran as one continuous string. A recitation can start mid-verse and run into the
 * next one, so a match may span several verses.
 */

export interface MatcherVerse {
    surahNumber: number;
    verseNumber: number;
    arabicText: string;
}

/** The part of one verse that was heard, as skeleton offsets within that verse. */
export interface MatchRange {
    verse: number;
    start: number;
    end: number;
}

export interface VerseMatch {
    surahNumber: number;
    /** First and last verse the recited passage covers (the same verse for a single-verse match). */
    fromVerse: number;
    toVerse: number;
    /** What was heard in each verse from fromVerse to toVerse. */
    ranges: MatchRange[];
    /** 0–1, how closely the transcript matches the text (1 = identical skeletons). */
    score: number;
}

export interface VerseIndex {
    text: string;
    /** starts[i] is where verse i begins in `text`; starts has one extra entry for the end. */
    starts: number[];
    verses: { surahNumber: number; verseNumber: number }[];
    grams: Map<string, number[]>;
    /** Whole-verse lookup for very short recitations like يس or طه, which n-grams can't place. */
    exact: Map<string, number[]>;
    script: MatcherScript;
}

/** What the text and the transcripts of an index are written in. */
interface MatcherScript {
    fold: (text: string) => string;
    /** Length of the n-grams that place a transcript. */
    gram: number;
    /** What is recited before a surah but is no part of its text: seeking refuge and the Basmala. */
    preludes: string[];
    /** A sound only heard when the reading starts at a word (el-hamdü); the text has the words joined. */
    opening?: RegExp;
}

const BUCKET = 16;
const MAX_GRAM_HITS = 3000;
// Enough alignments to find every place a common phrase occurs in the Quran
const CANDIDATES = 100;
const MIN_SCORE = 0.4;
/** Results within this much of the best score are all returned (all the 100%s and 95%s, or the 50%s and 45%s). */
const SCORE_BAND = 0.05;
/** Only keeps the screen usable; a recitation of a few words can occur this often. */
const MAX_RESULTS = 50;
const CONFIDENT_SCORE = 0.8;
const MAX_WEAK_RESULTS = 5;

const MARKS = /[\u0610-\u061Aً-ٰٟۖ-ۭ۔ـ‌‍\s]/g;
const DROPPED = /[\u0654اأإآٱء]/g;

/** Reduces Arabic text to a comparable consonant skeleton. */
export const toSkeleton = (text: string): string =>
    text
        .replace(MARKS, '')
        .replace(DROPPED, '')
        .replace(/ى/g, 'ي')
        .replace(/ئ/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ة/g, 'ه')
        .replace(/[^ء-ي]/g, '');

const LETTERS: MatcherScript = {
    fold: toSkeleton,
    gram: 3,
    preludes: ['أعوذ بالله من الشيطان الرجيم', 'بسم الله الرحمن الرحيم'].map(toSkeleton),
};

/** Reduces the sounds of the speech models that hear sounds: long vowels to short ones, nasal and echo signs away. */
const foldSounds = (text: string): string =>
    text
        .replace(/[^ء-يَُِۥۦںٲ۾]|ـ/g, '')
        .replace(/[اٲ]/g, 'َ')
        .replace(/ۥ/g, 'ُ')
        .replace(/ۦ/g, 'ِ')
        .replace(/ں/g, 'ن')
        .replace(/۾/g, 'م')
        .replace(/(.)\1+/gu, '$1');

/** Vowels are written too, so a few sounds say less than as many consonants. */
export const SOUNDS: MatcherScript = {
    fold: foldSounds,
    gram: 5,
    preludes: ['ءَعُۥذُبِلَاهِمِنَشَيطَانِرَجِۦم', 'بِسمِلَاهِرَحمَانِرَحِۦم'].map(foldSounds),
    opening: /^ء[َُِ]/,
};

export const buildVerseIndex = (verses: MatcherVerse[], script: MatcherScript = LETTERS): VerseIndex => {
    const parts: string[] = [];
    const starts: number[] = [];
    const exact = new Map<string, number[]>();
    let pos = 0;
    verses.forEach((verse, i) => {
        const skeleton = script.fold(verse.arabicText);
        starts.push(pos);
        parts.push(skeleton);
        pos += skeleton.length;
        if (skeleton.length <= 8) exact.set(skeleton, [...(exact.get(skeleton) ?? []), i]);
    });
    starts.push(pos);
    const text = parts.join('');

    const grams = new Map<string, number[]>();
    for (let i = 0; i + script.gram <= text.length; i++) {
        const gram = text.slice(i, i + script.gram);
        const list = grams.get(gram);
        if (list) list.push(i);
        else grams.set(gram, [i]);
    }

    return {
        text,
        starts,
        verses: verses.map(v => ({ surahNumber: v.surahNumber, verseNumber: v.verseNumber })),
        grams,
        exact,
        script,
    };
};

/** Length of a verse in the index's own signs. */
export const verseLength = (index: VerseIndex, surahNumber: number, verseNumber: number): number => {
    const i = index.verses.findIndex(verse => verse.surahNumber === surahNumber && verse.verseNumber === verseNumber);
    return i < 0 ? 0 : index.starts[i + 1] - index.starts[i];
};

/** Index of the verse containing text position `pos`. */
const verseAt = (index: VerseIndex, pos: number): number => {
    let lo = 0;
    let hi = index.verses.length - 1;
    while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2);
        if (index.starts[mid] <= pos) lo = mid;
        else hi = mid - 1;
    }
    return lo;
};

/**
 * Which words of a verse were heard. `words` are the verse's displayed words in order and
 * `range` is the heard part in skeleton offsets; a word counts when at least half of its
 * letters fall inside, so a slightly ragged edge in the transcript doesn't split a word.
 */
export const markMatchedWords = (words: string[], range: MatchRange): boolean[] => {
    let offset = 0;
    return words.map(word => {
        const length = toSkeleton(word).length;
        const overlap = Math.min(range.end, offset + length) - Math.max(range.start, offset);
        offset += length;
        return length > 0 && overlap * 2 >= length;
    });
};

/** Letters the speech model may get wrong in what comes before a surah */
const PRELUDE_SLACK = 2;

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

/** The query without a leading isti'adha and Basmala; unchanged when nothing would be left after them */
const withoutPrelude = (query: string, preludes: string[]): string => {
    let rest = query;
    for (const prelude of preludes) {
        let cut = 0;
        let best = PRELUDE_SLACK + 1;
        for (let length = prelude.length - PRELUDE_SLACK; length <= prelude.length + PRELUDE_SLACK; length++) {
            if (length >= rest.length - 1) break;
            const distance = editDistance(rest.slice(0, length), prelude);
            if (distance < best || (distance === best && length === prelude.length)) {
                best = distance;
                cut = length;
            }
        }
        if (best <= PRELUDE_SLACK) rest = rest.slice(cut);
    }
    return rest;
};

/**
 * Edit distance of `query` against the best-matching substrings of text[from, to).
 * Returns the distance and the bounds of every place that reaches it: a phrase can stand twice in one window.
 */
const alignInWindow = (query: string, text: string, from: number, to: number) => {
    const width = to - from;
    // prev/cur[j] = distance of query[0..i) ending at text[from + j); start[j] = where that alignment began
    let prev = new Int32Array(width + 1);
    let cur = new Int32Array(width + 1);
    let prevStart = new Int32Array(width + 1);
    let curStart = new Int32Array(width + 1);
    for (let j = 0; j <= width; j++) prevStart[j] = j;

    for (let i = 1; i <= query.length; i++) {
        cur[0] = i;
        curStart[0] = 0;
        const q = query.charCodeAt(i - 1);
        for (let j = 1; j <= width; j++) {
            const sub = prev[j - 1] + (text.charCodeAt(from + j - 1) === q ? 0 : 1);
            const del = prev[j] + 1;
            const ins = cur[j - 1] + 1;
            if (sub <= del && sub <= ins) {
                cur[j] = sub;
                curStart[j] = prevStart[j - 1];
            } else if (del <= ins) {
                cur[j] = del;
                curStart[j] = prevStart[j];
            } else {
                cur[j] = ins;
                curStart[j] = curStart[j - 1];
            }
        }
        [prev, cur] = [cur, prev];
        [prevStart, curStart] = [curStart, prevStart];
    }

    const distance = prev.reduce((a, b) => Math.min(a, b));
    const places: { start: number; end: number }[] = [];
    for (let j = 0; j <= width; j++) {
        const start = from + prevStart[j];
        if (prev[j] === distance && start >= (places[places.length - 1]?.end ?? from)) places.push({ start, end: from + j });
    }
    return { distance, places };
};

export const findVerses = (index: VerseIndex, transcript: string): VerseMatch[] => {
    const query = index.script.fold(transcript);
    const { preludes, opening } = index.script;
    const queries = [query, withoutPrelude(query, preludes)];
    if (opening) queries.push(...queries.map(said => said.replace(opening, '')));
    // A shortened one only when it matches better: the Basmala is also the text of 1:1 and part of 27:30
    return [...new Set(queries)]
        .map(said => searchVerses(index, said))
        .reduce((best, matches) => ((matches[0]?.score ?? 0) > (best[0]?.score ?? 0) ? matches : best));
};

const searchVerses = (index: VerseIndex, query: string): VerseMatch[] => {
    if (query.length < 2) return [];

    const exactHits = (index.exact.get(query) ?? []).map(i => ({
        surahNumber: index.verses[i].surahNumber,
        fromVerse: index.verses[i].verseNumber,
        toVerse: index.verses[i].verseNumber,
        ranges: [{ verse: index.verses[i].verseNumber, start: 0, end: index.starts[i + 1] - index.starts[i] }],
        score: 1,
    }));
    if (exactHits.length) return exactHits.slice(0, MAX_RESULTS);

    // Vote for alignments: a shared n-gram at query[i] and text[p] suggests the query starts near p - i
    const gram = Math.min(index.script.gram, query.length);
    const votes = new Map<number, number>();
    for (let i = 0; i + gram <= query.length; i++) {
        const hits = gram === index.script.gram ? index.grams.get(query.slice(i, i + gram)) : undefined;
        if (!hits || hits.length > MAX_GRAM_HITS) continue;
        for (const p of hits) {
            const bucket = Math.floor((p - i) / BUCKET);
            votes.set(bucket, (votes.get(bucket) ?? 0) + 1);
        }
    }
    const candidates = [...votes.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, CANDIDATES)
        .map(([bucket]) => bucket);

    const slack = BUCKET + Math.ceil(query.length * 0.3);
    const matches: (VerseMatch & { firstVerse: number; coverage: number })[] = [];
    for (const bucket of candidates) {
        const from = Math.max(0, bucket * BUCKET - slack);
        const to = Math.min(index.text.length, bucket * BUCKET + BUCKET + query.length + slack);
        const { distance, places } = alignInWindow(query, index.text, from, to);
        const score = 1 - distance / query.length;
        if (score < MIN_SCORE) continue;
        for (const { start, end } of places) {
            if (end <= start) continue;
            // A match never spans two surahs: one that crosses a boundary belongs to the surah holding most of it
            // (a stray word before a surah aligns onto the end of the one before)
            const heard = new Map<number, { first: number; length: number }>();
            for (let i = verseAt(index, start); i < index.verses.length && index.starts[i] < end; i++) {
                const length = Math.min(end, index.starts[i + 1]) - Math.max(start, index.starts[i]);
                const share = heard.get(index.verses[i].surahNumber);
                if (share) share.length += length;
                else heard.set(index.verses[i].surahNumber, { first: i, length });
            }
            const shares = [...heard];
            const [surahNumber, { first, length: heardLength }] = shares.reduce((a, b) => (b[1].length > a[1].length ? b : a), shares[0]);
            const ranges: MatchRange[] = [];
            for (let i = first; i < index.verses.length && index.verses[i].surahNumber === surahNumber && index.starts[i] < end; i++) {
                ranges.push({
                    verse: index.verses[i].verseNumber,
                    start: Math.max(start, index.starts[i]) - index.starts[i],
                    end: Math.min(end, index.starts[i + 1]) - index.starts[i],
                });
            }
            // Share of the covered verses that was heard: on a tie, a whole verse beats a phrase inside a longer one
            const last = first + ranges.length - 1;
            const coverage = heardLength / (index.starts[last + 1] - index.starts[first]);
            matches.push({
                firstVerse: first,
                coverage,
                surahNumber,
                fromVerse: ranges[0].verse,
                toVerse: ranges[ranges.length - 1].verse,
                ranges,
                score,
            });
        }
    }

    matches.sort((a, b) => b.score - a.score || b.coverage - a.coverage);
    const seen = new Set<number>();
    const unique = matches.filter(m => !seen.has(m.firstVerse) && seen.add(m.firstVerse));
    const best = unique[0]?.score ?? 0;
    // A good match can legitimately occur in many places; weak ones are mostly noise, so keep few
    const cap = best >= CONFIDENT_SCORE ? MAX_RESULTS : MAX_WEAK_RESULTS;
    return unique
        .filter(m => m.score >= best - SCORE_BAND - 1e-9)
        .slice(0, cap)
        .map(({ firstVerse: _, coverage: __, ...m }) => m);
};
