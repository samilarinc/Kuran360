import type { TFunction } from 'i18next';
import { myVersesId, VerseRange } from '@/services/myVersesMerge';
import { getSurahNameByNumber } from '@/utils/surahName';

interface MyVersesPreset extends VerseRange {
    /** Its name is `myVerses.presets.<id>` in the locale files */
    id: string;
}

const preset = (id: string, surah: number, from: number, to = from): MyVersesPreset => ({ id, surah, from, to });

/** Passages many people know by name, offered ready to add */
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

/** "Bakara 255", "Bakara 285-286" */
export const getRangeLabel = (t: TFunction, { surah, from, to }: VerseRange): string =>
    `${getSurahNameByNumber(t, surah)} ${from === to ? from : `${from}-${to}`}`;

/** The name the passage is known by, if it is one of the ready ones */
export const getPresetName = (t: TFunction, range: VerseRange): string | undefined => {
    const id = presetIds.get(myVersesId(range));
    return id && t(`myVerses.presets.${id}`);
};
