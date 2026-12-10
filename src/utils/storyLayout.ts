/**
 * Where everything goes on a 9:16 story picture (1080 × 1920 and the like). Story apps lay their own bars over
 * the top and bottom of the picture, so the app's mark sits below the top bar and the verse is centred between it
 * and whichever comes first: the mosque skyline or the reply bar. Shared by the web canvas and the phone layout.
 */
import { MARK_ASPECT } from './shareBackdrops';

export interface StoryText {
    arabic: string;
    translation: string;
    reference: string;
}

export interface StoryLayout {
    mark: { top: number; size: number; labelSize: number; labelY: number };
    arabic: { top: number; size: number; lineHeight: number; lines: string[] };
    ornament: { y: number; size: number; rule: number };
    translation: { top: number; size: number; lineHeight: number; lines: string[] };
    reference: { y: number; size: number };
    /** Room the verse block was given, for layouts that place the text themselves */
    content: { top: number; bottom: number; maxWidth: number };
}

/** Breaks a text into lines no wider than maxWidth at the given font size */
export type StoryWrap = (kind: 'arabic' | 'translation', fontSize: number, maxWidth: number) => string[];

const ARABIC_LINE = 1.9;
const TRANSLATION_LINE = 1.5;

/** Longer texts start smaller, so a short verse fills the picture and a long passage still fits */
const lengthFactor = (length: number, threshold: number) => (length > threshold ? Math.sqrt(threshold / length) : 1);

export const computeStoryLayout = (
    text: StoryText,
    width: number,
    height: number,
    textBottom: number,
    fontScale: number,
    wrap: StoryWrap,
): StoryLayout => {
    const k = width / 1080;
    const markSize = 60 * k;
    const markTop = height * 0.135;
    const labelSize = Math.round(26 * k);
    const labelY = markTop + markSize * MARK_ASPECT + 34 * k;

    const contentTop = labelY + height * 0.06;
    const contentBottom = Math.min(textBottom, height * 0.86) - 24 * k;
    const available = contentBottom - contentTop;
    const maxWidth = width - 240 * k;

    const gap = 46 * k;
    const ornamentSize = 11 * k;
    const referenceSize = Math.round(28 * k);
    const referenceGap = 40 * k;

    let arabicSize = Math.min(96 * k, Math.max(30 * k, 78 * k * lengthFactor(text.arabic.length, 70)) * fontScale);
    let translationSize = Math.min(48 * k, Math.max(24 * k, 40 * k * lengthFactor(text.translation.length, 160)) * fontScale);

    let arabicLines: string[] = [];
    let translationLines: string[] = [];
    let total = 0;
    for (let attempt = 0; attempt < 40; attempt++) {
        arabicLines = wrap('arabic', Math.round(arabicSize), maxWidth);
        translationLines = wrap('translation', Math.round(translationSize), maxWidth);
        total = arabicLines.length * arabicSize * ARABIC_LINE
            + gap * 2
            + translationLines.length * translationSize * TRANSLATION_LINE
            + referenceGap + referenceSize * 1.3;
        if (total <= available || arabicSize < 12 * k) break;
        arabicSize *= 0.93;
        translationSize *= 0.93;
    }
    arabicSize = Math.round(arabicSize);
    translationSize = Math.round(translationSize);

    const arabicTop = contentTop + Math.max(0, (available - total) / 2);
    const arabicHeight = arabicLines.length * arabicSize * ARABIC_LINE;
    const ornamentY = arabicTop + arabicHeight + gap;
    const translationTop = ornamentY + gap;
    const translationHeight = translationLines.length * translationSize * TRANSLATION_LINE;

    return {
        mark: { top: markTop, size: markSize, labelSize, labelY },
        arabic: { top: arabicTop, size: arabicSize, lineHeight: arabicSize * ARABIC_LINE, lines: arabicLines },
        ornament: { y: ornamentY, size: ornamentSize, rule: 70 * k },
        translation: { top: translationTop, size: translationSize, lineHeight: translationSize * TRANSLATION_LINE, lines: translationLines },
        reference: { y: translationTop + translationHeight + referenceGap + referenceSize * 0.65, size: referenceSize },
        content: { top: contentTop, bottom: contentBottom, maxWidth },
    };
};

/**
 * Line breaks guessed from average glyph widths, for layouts that can't measure text (React Native wraps the
 * text itself; this only has to be close enough to pick the font sizes).
 */
export const estimateWrap = (text: StoryText): StoryWrap => (kind, fontSize, maxWidth) => {
    const source = kind === 'arabic' ? text.arabic : text.translation;
    const perChar = fontSize * (kind === 'arabic' ? 0.42 : 0.5);
    const perLine = Math.max(1, Math.floor(maxWidth / perChar));
    const lines: string[] = [];
    let line = '';
    source.split(/\s+/).forEach(word => {
        const next = line ? `${line} ${word}` : word;
        if (next.length > perLine && line) {
            lines.push(line);
            line = word;
        } else {
            line = next;
        }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [''];
};
