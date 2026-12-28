import { SURAHS_BY_REVELATION, revelationOrderOf } from '../../src/data/revelationOrder';

describe('revelation order', () => {
    it('has each of the 114 surahs exactly once', () => {
        expect(SURAHS_BY_REVELATION).toHaveLength(114);
        expect([...SURAHS_BY_REVELATION].sort((a, b) => a - b)).toEqual(Array.from({ length: 114 }, (_, i) => i + 1));
    });

    it('gives a surah its place, as in the Kur\'an Yolu tafsir', () => {
        expect(revelationOrderOf(96)).toBe(1);
        expect(revelationOrderOf(1)).toBe(5);
        expect(revelationOrderOf(93)).toBe(11);
        expect(revelationOrderOf(71)).toBe(71);
        expect(revelationOrderOf(2)).toBe(87);
        expect(revelationOrderOf(110)).toBe(114);
    });
});
