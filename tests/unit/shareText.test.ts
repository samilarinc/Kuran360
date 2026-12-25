import { buildShareText, buildVerseText, buildXText, getVerseUrl, xLength } from '@/utils/shareText';

const verse = (arabicText: string, translation: string) => ({ arabicText, translation, surahName: 'Bakara', surahNumber: 2, verseNumber: 5 });
const count = (text: string, part: string) => text.split(part).length - 1;
/** X's own count: the link is always 23 */
const postLength = (text: string, url: string) => xLength(text.replace(url, '')) + 23;

describe('shared verse text', () => {
    const short = verse('قُلْ هُوَ اللّٰهُ اَحَدٌ', 'De ki: O, Allah’tır, tektir.');
    const url = getVerseUrl(short);

    it('has the link once, and not at all in the text sent beside a link', () => {
        expect(count(buildShareText(short), url)).toBe(1);
        expect(count(buildXText(short), url)).toBe(1);
        expect(count(buildVerseText(short), url)).toBe(0);
    });

    it('keeps the Arabic on X when everything fits', () => {
        expect(buildXText(short)).toContain(short.arabicText);
        expect(buildXText(short)).toContain(short.translation);
    });

    it('leaves the Arabic out on X before cutting the translation', () => {
        const long = verse('ا'.repeat(200), 'a'.repeat(200));
        expect(buildXText(long)).not.toContain('ا');
        expect(buildXText(long)).toContain(long.translation);
    });

    it('never goes over the X limit', () => {
        for (const length of [100, 254, 255, 256, 400, 3000]) {
            const text = buildXText(verse('ا'.repeat(length), 'ş'.repeat(length)));
            expect(postLength(text, url)).toBeLessThanOrEqual(280);
        }
    });
});
