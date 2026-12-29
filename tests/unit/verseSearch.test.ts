import { getMatchedWords } from '@/utils/arabicText';
import { excerptAround, findMatchRange, prepareQuery } from '@/utils/verseSearch';

const find = (text: string, query: string, fuzzy = false) => {
    const q = prepareQuery(query);
    return q ? findMatchRange(text, q, fuzzy) : null;
};
const hit = (text: string, query: string, fuzzy = false) => {
    const r = find(text, query, fuzzy);
    return r ? text.slice(r.start, r.end) : null;
};

describe('verse search', () => {
    it('ignores accents, case and the Turkish dotted i', () => {
        expect(hit('O, Rahmân ve Rahîm olandır', 'rahman')).toBe('Rahmân');
        expect(hit('ALLAH’ın adıyla', 'allahin')).toBe('ALLAH’ın');
        expect(hit('Işık ve nur', 'ışık')).toBe('Işık');
    });

    it('finds Arabic without its vowel marks', () => {
        const text = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
        expect(hit(text, 'الرحمن')).toBe('ٱلرَّحْمَٰن');
        expect(find(text, 'الرحمن')).not.toBeNull();
    });

    it('finds everyday Arabic spelling in the mushaf spelling', () => {
        const found = (text: string, query: string) => find(text, query) !== null;
        expect(found('دَاوُ۫دُ', 'داود')).toBe(true);
        expect(found('اِبْرٰه۪يمَ', 'إبراهيم')).toBe(true);
        expect(found('السَّمٰوَاتِ', 'السماوات')).toBe(true);
        expect(found('السَّمٰوَاتِ', 'السموات')).toBe(true);
        expect(found('الصَّلٰوةَ', 'الصلاة')).toBe(true);
        expect(found('الْمَلٰٓئِكَةِ', 'الملائكة')).toBe(true);
        expect(found('اٰمَنُوا', 'آمنوا')).toBe(true);
        expect(found('قُلْ', 'قال')).toBe(false);
        expect(hit('وَاَقٖيمُوا الصَّلٰوةَ', 'الصلاة')).toBe('الصَّلٰوة');
        expect(hit('وَاَقٖيمُوا الصَّلٰوةَ', 'الصلاه', true)).not.toBeNull();
    });

    it('matches transliteration hyphens and apostrophes', () => {
        expect(hit('Bismillâhir-rahmânir-rahîm', 'bismillahirrahmanirrahim')).toBe('Bismillâhir-rahmânir-rahîm');
        expect(find('er-Rahmân', 'er rahman')).not.toBeNull();
    });

    it('treats sentence punctuation as a space', () => {
        expect(hit('Rabbim, bana yardım et.', 'rabbim bana')).toBe('Rabbim, bana');
    });

    it('falls back to every word in any order, showing the first', () => {
        expect(hit('Yardım ister ve sabreder', 'sabreder yardım')).toBe('sabreder');
        expect(find('Yardım ister', 'sabreder yardım')).toBeNull();
    });

    it('finds near spellings only with fuzzy search on', () => {
        expect(find('Merhametli olan Allah', 'merhmetli')).toBeNull();
        expect(find('Merhametli olan Allah', 'merhmetli', true)).not.toBeNull();
    });

    it('has nothing to look for in an empty or punctuation-only query', () => {
        expect(prepareQuery('  ')).toBeNull();
        expect(prepareQuery('...')).toBeNull();
    });
});

describe('excerpt around a match', () => {
    const cut = (text: string, word: string) => {
        const start = text.indexOf(word);
        const excerpt = excerptAround(text, { start, end: start + word.length });
        return { ...excerpt, match: excerpt.text.slice(excerpt.start, excerpt.end) };
    };
    const filler = 'birkaç kelime daha '.repeat(30);

    it('leaves a short text as it is', () => {
        expect(cut('Sabredenleri müjdele!', 'Sabr')).toMatchObject({ text: 'Sabredenleri müjdele!', match: 'Sabr' });
    });

    it('keeps the match wherever it is and marks what is left out', () => {
        const atStart = cut(`sabır ${filler}`, 'sabır');
        const inMiddle = cut(`${filler}sabır ${filler}`, 'sabır');
        const atEnd = cut(`${filler}sabır`, 'sabır');
        for (const excerpt of [atStart, inMiddle, atEnd]) {
            expect(excerpt.match).toBe('sabır');
            expect(excerpt.text.length).toBeLessThan(200);
        }
        expect(atStart.text).toMatch(/^sabır.*…$/);
        expect(inMiddle.text).toMatch(/^….*…$/);
        expect(atEnd.text).toMatch(/^….*sabır$/);
    });

    it('keeps the match in a text without spaces, and a match longer than the excerpt', () => {
        expect(cut(`${'a'.repeat(300)}sabır${'b'.repeat(300)}`, 'sabır').match).toBe('sabır');
        expect(cut(`${filler}${'x'.repeat(250)} ${filler}`, 'x'.repeat(250)).match).toBe('x'.repeat(250));
    });
});

it('marks the found words of a verse without dropping any letter', () => {
    const verse = {
        arabicText: 'وَاسْتَعٖينُوابِالصَّبْرِوَالصَّلٰوةِۜوَاِنَّهَالَكَبٖيرَةٌاِلَّاعَلَىالْخَاشِعٖينَۙ',
        // عَلَى is missing from the word list, as in the source data
        wordTranslations: ['وَاسْتَعٖينُوا', 'بِالصَّبْرِ', 'وَالصَّلٰوةِۜ', 'وَاِنَّهَا', 'لَكَبٖيرَةٌ', 'اِلَّا', 'الْخَاشِعٖينَۙ']
            .map(arabic => ({ arabic, translation: '' })),
    };
    const words = getMatchedWords(verse, find(verse.arabicText, 'صبر')!);
    expect(words.map(word => word.text).join('')).toBe(verse.arabicText);
    expect(words.filter(word => word.matched).map(word => word.text)).toEqual(['بِالصَّبْرِ']);
});
