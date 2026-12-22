/** Pure text helpers for reading aloud (src/services/tts.ts). */

export type SpeechLanguage = 'tr' | 'en' | 'ar';

/** Browsers cut long utterances short (Chrome after ~15 s), so text is spoken in pieces of at most this length */
export const MAX_CHUNK_LENGTH = 200;

// A sentence: up to and including its end marks and any closing quotes or brackets
const SENTENCE = /[^.!?;…]+(?:[.!?;…]+[»”"')\]]*|$)|[.!?;…]+/g;

const splitSentences = (paragraph: string): string[] =>
    (paragraph.match(SENTENCE) ?? []).map(s => s.trim()).filter(Boolean);

/** Splits a piece that is still too long at commas, then at spaces, then hard */
const splitLong = (text: string, max: number): string[] => {
    const out: string[] = [];
    let rest = text.trim();
    while (rest.length > max) {
        const head = rest.slice(0, max + 1);
        let cut = head.lastIndexOf(', ');
        if (cut < max / 3) cut = head.lastIndexOf(' ');
        if (cut <= 0) cut = max;
        else cut += 1;
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
    return out;
};

/**
 * Splits text into speakable chunks of at most `max` characters: paragraphs first, then sentences, joining short
 * sentences back together up to the limit.
 */
export const splitIntoChunks = (text: string, max: number = MAX_CHUNK_LENGTH): string[] => {
    const chunks: string[] = [];
    for (const paragraph of text.split(/\n+/)) {
        const sentences = splitSentences(paragraph).flatMap(s => splitLong(s, max));
        let current = '';
        for (const sentence of sentences) {
            if (!sentence) continue;
            if (current && current.length + 1 + sentence.length > max) {
                chunks.push(current);
                current = sentence;
            } else {
                current = current ? `${current} ${sentence}` : sentence;
            }
        }
        if (current) chunks.push(current);
    }
    return chunks;
};

/** The language a translation is spoken in: the English ones carry "(English)" in their name */
export const translationLanguage = (translationName: string): SpeechLanguage =>
    /\(English\)/i.test(translationName) ? 'en' : 'tr';

/** Tafsir edition ids end in their language (e.g. muhtasar-en) */
export const editionLanguage = (edition: string): SpeechLanguage => {
    const suffix = edition.slice(edition.lastIndexOf('-') + 1);
    return suffix === 'en' || suffix === 'ar' ? suffix : 'tr';
};

/** The BCP 47 tag asked of the speech engine */
export const SPEECH_LOCALES: Record<SpeechLanguage, string> = { tr: 'tr-TR', en: 'en-US', ar: 'ar-SA' };
