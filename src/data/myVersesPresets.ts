import type { TFunction } from 'i18next';
import { myVersesId, VerseRange } from '@/services/myVersesMerge';
import { getSurahNameByNumber } from '@/utils/surahName';

interface MyVersesPreset extends VerseRange {
    /** Its name is `myVerses.presets.<id>` in the locale files */
    id: string;
}

const preset = (id: string, surah: number, from: number, to = from): MyVersesPreset => ({ id, surah, from, to });

/** Passages many people know by name, always on the My Verses page */
export const MY_VERSES_PRESETS: MyVersesPreset[] = [
    preset('ayetelKursi', 2, 255),
    preset('amenerrasulu', 2, 285, 286),
    preset('huvallahullezi', 59, 22, 24),
    preset('fatiha', 1, 1, 7),
    preset('ihlas', 112, 1, 4),
    preset('felak', 113, 1, 5),
    preset('nas', 114, 1, 6),
    preset('sehidallahu', 3, 18),
    preset('kulillahumme', 3, 26, 27),
    preset('lekadCaekum', 9, 128, 129),
    preset('salavat', 33, 56),
    preset('yunus', 21, 87),
    preset('rabbenaAtina', 2, 201),
    preset('ibrahim', 14, 40, 41),
    preset('nazar', 68, 51, 52),
];

const presetIds = new Map(MY_VERSES_PRESETS.map(p => [myVersesId(p), p.id]));

export const isReadyPassage = (range: VerseRange) => presetIds.has(myVersesId(range));

/** The user's passages without the ready ones, which are on the page anyway; one they gave their own name stays */
export const withoutReadyPassages = <T extends VerseRange & { name?: string }>(entries: T[]): T[] =>
    entries.filter(entry => !!entry.name || !isReadyPassage(entry));

/** "Bakara 255", "Bakara 285-286" */
export const getRangeLabel = (t: TFunction, { surah, from, to }: VerseRange): string =>
    `${getSurahNameByNumber(t, surah)} ${from === to ? from : `${from}-${to}`}`;

/** The user's own name for the passage, or the one it is known by if it is one of the ready ones */
export const getPassageName = (t: TFunction, range: VerseRange & { name?: string }): string | undefined => {
    const id = presetIds.get(myVersesId(range));
    return range.name ?? (id && t(`myVerses.presets.${id}`));
};
