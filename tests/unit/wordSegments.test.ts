import { getSpacedArabicText, getWordSegments } from '@/utils/arabicText';

const verse = {
    arabicText: 'مَالَمْتَمَسُّوهُنَّمِنْشَيْءٍ',
    wordTranslations: [{ arabic: 'تَمَسُّوهُنَّ', translation: '' }, { arabic: 'شَيْءٍ', translation: '' }],
};

test('particles the word list skips are spaced, also two in a row', () => {
    expect(getSpacedArabicText(verse)).toBe('مَا لَمْ تَمَسُّوهُنَّ مِنْ شَيْءٍ');
    expect(getWordSegments(verse)).toHaveLength(2);
});
