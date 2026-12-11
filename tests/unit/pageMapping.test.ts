import { getSurahVerseCount, pageEndsSurah } from '../../src/data/pageMapping';

describe('surah ends on mushaf pages', () => {
    it('counts the verses of a surah', () => {
        expect(getSurahVerseCount(1)).toBe(7);
        expect(getSurahVerseCount(2)).toBe(286);
        expect(getSurahVerseCount(114)).toBe(6);
        expect(getSurahVerseCount(115)).toBe(0);
    });

    it('knows the pages a surah ends on, at the page end or mid-page', () => {
        expect(pageEndsSurah(1)).toBe(true);
        expect(pageEndsSurah(2)).toBe(false);
        expect(pageEndsSurah(49)).toBe(true);
        expect(pageEndsSurah(604)).toBe(true);
    });
});
