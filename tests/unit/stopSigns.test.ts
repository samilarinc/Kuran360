import { withStandardStopSigns } from '@/utils/stopSigns';
import { foldForSearch } from '@/utils/searchFold';

test('Diyanet font stop signs become the standard ط and ز, one character for one', () => {
    const source = 'سَمْعِهِمْ\u06DC غِشَاوَةٌ\u06D8 بِمُؤْمِنٖينَ\u06E2';
    const text = withStandardStopSigns(source);
    expect(text).toBe('سَمْعِهِمْ\u0615 غِشَاوَةٌ\u0617 بِمُؤْمِنٖينَ\u06E2');
    expect(text).toHaveLength(source.length);
    expect(foldForSearch(text)).toBe(foldForSearch(source));
});
