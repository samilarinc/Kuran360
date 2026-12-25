// Arabic short vowels, tanween, shadda, sukun and hamza marks; the Quran's annotation signs (U+0610-061A, U+06D4, U+06D6-06ED)
// and the zero width joiners, which are not typed either
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u06D4\u06D6-\u06ED\u200C\u200D]/g;
const DAGGER_ALEF = /\u0670/g;
// Latin accents (â, î, û, ā, ...) after NFD decomposition
const LATIN_MARKS = /[̀-ͯ]/g;
// Apostrophes, ayn/hamza signs and hyphens in transliterations (el-Mü’min, Al-‘Azīz)
const PUNCTUATION = /[’‘'`´ʼʻ\-]/g;

/**
 * Folds text for forgiving search: lowercase, accents and Arabic vowel marks removed,
 * Turkish dotless ı treated as i, transliteration punctuation dropped.
 * "er-Rahmân", "rahman" and "ER RAHMAN" all fold to a string containing "rahman".
 */
export const foldForSearch = (text: string, keepDaggerAlef = false): string => {
    const folded = text
        .replace(/İ/g, 'i')
        .replace(/I/g, 'i')
        .toLowerCase()
        .replace(/ı/g, 'i')
        // The Quran's alef wasla and alef maqsura against the plain alef and ya a keyboard types; the tatweel is only stretching
        .replace(/ٱ/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ـ/g, '')
        .normalize('NFD')
        .replace(LATIN_MARKS, '')
        .replace(ARABIC_MARKS, '')
        .replace(PUNCTUATION, '')
        .replace(/\s+/g, ' ')
        .trim();
    return keepDaggerAlef ? folded : folded.replace(DAGGER_ALEF, '');
};

/** True when every word of the query appears in one of the fields (all folded). */
export const matchesSearch = (query: string, fields: string[]): boolean => {
    const words = foldForSearch(query).split(' ').filter(Boolean);
    if (words.length === 0) return true;
    const haystack = fields.map(field => foldForSearch(field)).join(' ');
    return words.every(word => haystack.includes(word));
};
