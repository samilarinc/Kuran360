import type { TafsirBlock } from '@/services/tafsir';

/** Pure logic of the tafsir page: which passage a verse belongs to and what comes before and after it. */

const TOTAL_SURAHS = 114;

export interface TafsirPassage {
    from: number;
    to: number;
    /** Null when the source has nothing for the verse */
    text: string | null;
}

/** Where in a surah to open: at a verse, or at its first or last passage */
export type TafsirAnchor = number | 'first' | 'last';

export interface TafsirPlace {
    surah: number;
    anchor: TafsirAnchor;
}

export interface TafsirNeighbour extends TafsirPlace {
    /** The verses it covers; none in a neighbouring surah, whose passages aren't loaded yet */
    verses?: { from: number; to: number };
}

/**
 * A source's blocks as passages in verse order that never share a verse. A few blocks overlap (two notes on one
 * verse, or a verse and then a range starting with it): those become one passage, so none is out of reach. A few
 * others start past their end by mistake in the source; their end is the verse.
 */
export const toPassages = (blocks: TafsirBlock[], verseCount: number): TafsirPassage[] => {
    const passages: { from: number; to: number; text: string }[] = [];
    const ordered = blocks
        .map(({ from, to, text }) => ({ from: Math.max(1, Math.min(from, to)), to: Math.min(verseCount, to), text }))
        .filter(({ from, to, text }) => from <= to && text.trim() !== '')
        .sort((a, b) => a.from - b.from);
    for (const block of ordered) {
        const last = passages[passages.length - 1];
        if (last && block.from <= last.to) {
            last.to = Math.max(last.to, block.to);
            last.text = `${last.text}\n\n${block.text}`;
        } else {
            passages.push(block);
        }
    }
    return passages;
};

/** The verse an anchor stands for before the passages are known */
export const anchorVerse = (anchor: TafsirAnchor, verseCount: number): number => {
    if (anchor === 'first') return 1;
    if (anchor === 'last') return verseCount;
    return Math.max(1, Math.min(verseCount, anchor));
};

/** The passage to show and the verse it was opened at; a verse the source skips comes alone, without a text */
export const passageAt = (
    passages: TafsirPassage[], anchor: TafsirAnchor, verseCount: number,
): { passage: TafsirPassage; verse: number } => {
    const edge = anchor === 'first' ? passages[0] : anchor === 'last' ? passages[passages.length - 1] : undefined;
    if (edge) return { passage: edge, verse: edge.from };
    const verse = anchorVerse(anchor, verseCount);
    const passage = passages.find(p => p.from <= verse && verse <= p.to) ?? { from: verse, to: verse, text: null };
    return { passage, verse };
};

/** The passages before and after the shown one: past the surah's ends, the neighbouring surah's last or first */
export const neighboursOf = (
    passages: TafsirPassage[], shown: TafsirPassage, surah: number,
): { previous: TafsirNeighbour | null; next: TafsirNeighbour | null } => {
    const inSurah = (p: TafsirPassage | undefined): TafsirNeighbour | null =>
        (p ? { surah, anchor: p.from, verses: { from: p.from, to: p.to } } : null);
    return {
        previous: inSurah(passages.filter(p => p.to < shown.from).pop())
            ?? (surah > 1 ? { surah: surah - 1, anchor: 'last' } : null),
        next: inSurah(passages.find(p => p.from > shown.to))
            ?? (surah < TOTAL_SURAHS ? { surah: surah + 1, anchor: 'first' } : null),
    };
};

/** The commentary's paragraphs, split at its blank lines */
export const splitParagraphs = (text: string): string[] =>
    text.split(/\n[^\S\n]*\n/).map(paragraph => paragraph.trim()).filter(Boolean);

/** A passage longer than this shows only part of its verses at first */
export const MAX_VERSES_SHOWN = 5;
const VERSES_WHEN_SHORTENED = 3;

/** The verses standing by the commentary before all are asked for: for a long passage a few, from the opened verse on */
export const shortenedVerses = (from: number, to: number, verse: number): { from: number; to: number } => {
    if (to - from + 1 <= MAX_VERSES_SHOWN) return { from, to };
    const start = Math.max(from, Math.min(verse, to - VERSES_WHEN_SHORTENED + 1));
    return { from: start, to: start + VERSES_WHEN_SHORTENED - 1 };
};
