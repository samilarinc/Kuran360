/**
 * Colored tajweed: the rule groups painted over the verse text and the split of a verse's text into colored runs.
 * The spans come from public/tajweed.json (scripts/build_tajweed.py); loading it is in services/tajweed.ts.
 */

/** Display groups, in the order of their indexes in tajweed.json (GROUPS in scripts/build_tajweed.py). */
export const TAJWEED_GROUPS = ['gunne', 'ihfa', 'iklab', 'idgam', 'kalkale', 'med', 'uzunMed', 'silent'] as const;
export type TajweedGroup = typeof TAJWEED_GROUPS[number];

/**
 * The groups painted on screen. The natural med (med-i tabîî, 'med') is left plain, as in Turkish tajweed mushafs:
 * the source marks it only in some places (a dagger alef here, a written alif there), so painting it looked random.
 */
export const SHOWN_TAJWEED_GROUPS: readonly TajweedGroup[] = TAJWEED_GROUPS.filter(group => group !== 'med');
const SHOWN = new Set<TajweedGroup>(SHOWN_TAJWEED_GROUPS);

/** [start, end, group index]: offsets into the verse's `arabicText` (the source string, without spaces). */
export type TajweedSpan = [number, number, number];

export interface TajweedRun {
    text: string;
    group: TajweedGroup | null;
}

/**
 * Splits each part shown on screen (the words from getWordSegments, or the whole spaced line) into runs of one
 * tajweed group. The parts are the source text in order with spaces added or trimmed between words, so they are
 * walked along the source text; an added space takes no color. Offsets in tajweed.json count code points, which
 * match JS string indexes because the Quran text is all in the Basic Multilingual Plane.
 */
export const getTajweedRuns = (text: string, parts: string[], spans: TajweedSpan[]): TajweedRun[][] => {
    const groups: (TajweedGroup | null)[] = new Array(text.length).fill(null);
    for (const [start, end, group] of spans) {
        const shown = TAJWEED_GROUPS[group];
        if (!shown || !SHOWN.has(shown)) continue;
        for (let i = start; i < end && i < text.length; i++) groups[i] = shown;
    }
    let pos = 0;
    return parts.map(part => {
        const runs: TajweedRun[] = [];
        for (const char of part) {
            const isSpace = /\s/.test(char);
            if (!isSpace) {
                while (pos < text.length && /\s/.test(text[pos])) pos++;
            }
            let group: TajweedGroup | null = null;
            if (text[pos] === char) {
                group = groups[pos];
                pos++;
            }
            const last = runs[runs.length - 1];
            if (last && last.group === group) last.text += char;
            else runs.push({ text: char, group });
        }
        return runs;
    });
};
