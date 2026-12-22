import { editionLanguage, splitIntoChunks, translationLanguage } from '@/utils/speechText';

describe('splitIntoChunks', () => {
    it('keeps short text whole', () => {
        expect(splitIntoChunks('Hamd, âlemlerin Rabbi Allah’a mahsustur.')).toEqual(['Hamd, âlemlerin Rabbi Allah’a mahsustur.']);
    });

    it('returns nothing for empty text', () => {
        expect(splitIntoChunks('')).toEqual([]);
        expect(splitIntoChunks('  \n ')).toEqual([]);
    });

    it('splits paragraphs apart', () => {
        expect(splitIntoChunks('Birinci.\n\nİkinci.')).toEqual(['Birinci.', 'İkinci.']);
    });

    it('joins sentences up to the limit and breaks between sentences', () => {
        const text = 'Bir iki üç. Dört beş altı! Yedi sekiz dokuz? On.';
        expect(splitIntoChunks(text, 30)).toEqual(['Bir iki üç. Dört beş altı!', 'Yedi sekiz dokuz? On.']);
    });

    it('keeps closing quotes with their sentence', () => {
        expect(splitIntoChunks('“Selam.” Dedi.', 8)).toEqual(['“Selam.”', 'Dedi.']);
    });

    it('cuts an over-long sentence at commas or spaces, never past the limit', () => {
        const sentence = Array.from({ length: 60 }, (_, i) => `kelime${i}`).join(', ') + '.';
        const chunks = splitIntoChunks(sentence, 100);
        expect(chunks.length).toBeGreaterThan(1);
        chunks.forEach(chunk => expect(chunk.length).toBeLessThanOrEqual(100));
        expect(chunks.join(' ')).toBe(sentence);
    });

    it('hard-cuts a word longer than the limit', () => {
        expect(splitIntoChunks('a'.repeat(25), 10)).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)]);
    });
});

describe('speech languages', () => {
    it('reads English translations in English, the rest in Turkish', () => {
        expect(translationLanguage('Yusuf Ali (English)')).toBe('en');
        expect(translationLanguage('Diyanet İşleri Meali (Yeni)')).toBe('tr');
    });

    it('takes a tafsir edition’s language from its id', () => {
        expect(editionLanguage('muhtasar-en')).toBe('en');
        expect(editionLanguage('jalalayn-ar')).toBe('ar');
        expect(editionLanguage('elmalilitam-tr')).toBe('tr');
    });
});
