import { VerseShareData } from '@/types';

const APP_URL = 'https://kuran360.com';
const X_LIMIT = 280;
/** X counts every link as 23 characters, whatever its length */
const X_LINK_LENGTH = 23;

export const getVerseUrl = ({ surahNumber, verseNumber }: Pick<VerseShareData, 'surahNumber' | 'verseNumber'>): string =>
    `${APP_URL}/surah/${surahNumber}/verse/${verseNumber}`;

/** Length as X counts it: letters up to U+10FF (Latin, Arabic) and common punctuation are 1, everything else 2 */
export const xLength = (text: string): number =>
    Array.from(text.normalize('NFC')).reduce((sum, char) => {
        const code = char.codePointAt(0) ?? 0;
        const single = code <= 4351 || (code >= 8192 && code <= 8205) || (code >= 8208 && code <= 8223) || (code >= 8242 && code <= 8247);
        return sum + (single ? 1 : 2);
    }, 0);

const cutForX = (text: string, max: number): string => {
    if (xLength(text) <= max) return text;
    const ellipsis = '…';
    let cut = '';
    let length = xLength(ellipsis);
    for (const char of text.normalize('NFC')) {
        length += xLength(char);
        if (length > max) break;
        cut += char;
    }
    return cut.trimEnd() + ellipsis;
};

/** The verse and its translation, without the link */
export const buildVerseText = ({ arabicText, translation }: VerseShareData): string => {
    // Right-to-left embedding, so the Arabic line keeps its order inside a left-to-right message
    const arabic = `\u202B${arabicText}\u202C`;
    return [arabic, translation?.trim()].filter(Boolean).join('\n\n');
};

export const buildShareText = (verse: VerseShareData): string => `${buildVerseText(verse)}\n\n${getVerseUrl(verse)}`;

/** Fits X's limit: the Arabic is left out when it doesn't fit next to the translation, then the translation is cut */
export const buildXText = (verse: VerseShareData): string => {
    const separator = '\n\n';
    const budget = X_LIMIT - X_LINK_LENGTH - separator.length;
    const translation = verse.translation?.trim() ?? '';
    const both = [verse.arabicText, translation].filter(Boolean).join(separator);
    const body = xLength(both) <= budget ? both : cutForX(translation || verse.arabicText, budget);
    return `${body}${separator}${getVerseUrl(verse)}`;
};
