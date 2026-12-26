import type { VerseShareData } from '@/types';

const mockLoadSurah = jest.fn(async (_surah: number): Promise<unknown> => null);

jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string, values: object) => `${key} ${JSON.stringify(values)}` } }));
jest.mock('@/data/quranData', () => ({
    getSurahsList: () => [{ number: 2, verseCount: 286 }, { number: 108, verseCount: 3 }],
    loadSurah: (surah: number) => mockLoadSurah(surah),
}));

import { buildVerseRangeShareData, getMaxRangeEnd, getVerseFileName, getVerseLabel, MAX_SHARE_VERSES } from '@/utils/verseRange';

const base: VerseShareData = { surahNumber: 2, surahName: 'Bakara', verseNumber: 5, arabicText: 'أ ب', translation: 'seçilen meal' };
const verse = (number: number) => ({
    number, arabicText: `ك${number} ل`, translation: `meal ${number}`, allTranslations: number === 7 ? {} : { other: `diğer ${number}` },
});

beforeEach(() => {
    jest.clearAllMocks();
    // Out of order on purpose
    mockLoadSurah.mockImplementation(async () => ({ verses: [8, 4, 6, 5, 7].map(verse) }));
});

it.each([[2, 5, 5 + MAX_SHARE_VERSES - 1], [2, 280, 286], [108, 2, 3], [999, 4, 4]])(
    'a range in surah %i from verse %i can end at %i', (surah, start, end) => {
        expect(getMaxRangeEnd(surah, start)).toBe(end);
    });

it('labels one verse or a range, in Latin or Arabic digits', () => {
    expect(getVerseLabel(base)).toBe('share.verseLabel {"surah":"Bakara","verse":"5"}');
    expect(getVerseLabel({ ...base, verseNumberEnd: 5 })).toBe('share.verseLabel {"surah":"Bakara","verse":"5"}');
    expect(getVerseLabel({ ...base, verseNumberEnd: 12 }, 'arabic')).toBe('share.verseRangeLabel {"surah":"Bakara","start":"٥","end":"١٢"}');
});

it.each([
    ['İnşirah', undefined, 'Insirah_Verse_5.png'],
    ['Âl-i İmrân', 7, 'Al_i_Imran_Verse_5-7.png'],
    ['Fatır', undefined, 'Fatir_Verse_5.png'],
    ['سورة', undefined, 'Surah_Verse_5.png'],
])('names the file of %s', (surahName, verseNumberEnd, name) => {
    expect(getVerseFileName({ ...base, surahName, verseNumberEnd }, 'png')).toBe(name);
});

it('joins a range, keeping the picked translation for the first verse', async () => {
    expect(await buildVerseRangeShareData(base, 7, 'other')).toEqual({
        ...base,
        arabicText: 'ك5 ل ﴿٥﴾ ك6 ل ﴿٦﴾ ك7 ل ﴿٧﴾',
        translation: '(5) seçilen meal (6) diğer 6 (7) meal 7',
        verseNumberEnd: 7,
    });
    expect((await buildVerseRangeShareData(base, 6)).translation).toBe('(5) seçilen meal (6) meal 6');
});

it('ends the range at the last verse there is', async () => {
    expect((await buildVerseRangeShareData(base, 12)).verseNumberEnd).toBe(8);
});

it.each([
    ['ends where it starts', 5, async () => ({ verses: [] })],
    ['has one downloaded verse', 7, async () => ({ verses: [verse(5)] })],
    ['has no surah', 7, async () => null],
])('stays a single verse when the range %s', async (_name, end, surah) => {
    mockLoadSurah.mockImplementation(surah);
    expect(await buildVerseRangeShareData({ ...base, verseNumberEnd: 9 }, end)).toEqual({ ...base, verseNumberEnd: undefined });
});
