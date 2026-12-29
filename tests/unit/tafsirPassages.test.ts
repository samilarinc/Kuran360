import { anchorVerse, neighboursOf, passageAt, shortenedVerses, splitParagraphs, toPassages } from '@/utils/tafsirPassages';

const block = (from: number, to: number, text = `${from}-${to}`) => ({ from, to, text });

describe('toPassages', () => {
    it('keeps separate blocks as they are, in verse order', () => {
        expect(toPassages([block(4, 7), block(1, 3)], 7)).toEqual([block(1, 3), block(4, 7)]);
    });

    it('joins blocks that share a verse, keeping both texts', () => {
        expect(toPassages([block(20, 20, 'a'), block(20, 21, 'b'), block(22, 22, 'c')], 38))
            .toEqual([block(20, 21, 'a\n\nb'), block(22, 22, 'c')]);
    });

    it('reads a block that starts past its end as its end verse', () => {
        expect(toPassages([block(67, 67), block(100, 85, 'a'), block(101, 85, 'b')], 85))
            .toEqual([block(67, 67), block(85, 85, 'a\n\nb')]);
    });

    it('drops blocks without a text', () => {
        expect(toPassages([block(1, 1, ' '), block(2, 2)], 3)).toEqual([block(2, 2)]);
    });
});

describe('passageAt', () => {
    const passages = [block(2, 4), block(6, 9)];

    it('finds the passage around a verse and keeps the verse', () => {
        expect(passageAt(passages, 7, 10)).toEqual({ passage: block(6, 9), verse: 7 });
    });

    it('opens the first and the last passage', () => {
        expect(passageAt(passages, 'first', 10)).toEqual({ passage: block(2, 4), verse: 2 });
        expect(passageAt(passages, 'last', 10)).toEqual({ passage: block(6, 9), verse: 6 });
    });

    it('gives a verse without commentary on its own', () => {
        expect(passageAt(passages, 5, 10)).toEqual({ passage: { from: 5, to: 5, text: null }, verse: 5 });
        expect(passageAt([], 'first', 10).passage).toEqual({ from: 1, to: 1, text: null });
        expect(passageAt([], 'last', 10).passage).toEqual({ from: 10, to: 10, text: null });
    });

    it('keeps a verse from an address inside the surah', () => {
        expect(anchorVerse(900, 286)).toBe(286);
        expect(anchorVerse(0, 286)).toBe(1);
    });
});

describe('neighboursOf', () => {
    const passages = [block(1, 3), block(5, 8), block(9, 9)];

    it('goes to the passages on both sides', () => {
        expect(neighboursOf(passages, passages[1], 2)).toEqual({
            previous: { surah: 2, anchor: 1, verses: { from: 1, to: 3 } },
            next: { surah: 2, anchor: 9, verses: { from: 9, to: 9 } },
        });
    });

    it('works from a verse without commentary', () => {
        const { previous, next } = neighboursOf(passages, { from: 4, to: 4, text: null }, 2);
        expect([previous?.anchor, next?.anchor]).toEqual([1, 5]);
    });

    it('crosses into the neighbouring surahs', () => {
        expect(neighboursOf(passages, passages[0], 2).previous).toEqual({ surah: 1, anchor: 'last' });
        expect(neighboursOf(passages, passages[2], 2).next).toEqual({ surah: 3, anchor: 'first' });
        expect(neighboursOf([], { from: 1, to: 1, text: null }, 80)).toEqual({
            previous: { surah: 79, anchor: 'last' }, next: { surah: 81, anchor: 'first' },
        });
    });

    it('ends at the first and the last surah', () => {
        expect(neighboursOf(passages, passages[0], 1).previous).toBeNull();
        expect(neighboursOf(passages, passages[2], 114).next).toBeNull();
    });
});

it('splits paragraphs at blank lines only', () => {
    expect(splitParagraphs('a\nb\n\nc\n \n\n d ')).toEqual(['a\nb', 'c', 'd']);
});

describe('shortenedVerses', () => {
    it('shows a short passage whole', () => {
        expect(shortenedVerses(1, 5, 3)).toEqual({ from: 1, to: 5 });
    });

    it('starts a long passage at the opened verse, within the passage', () => {
        expect(shortenedVerses(2, 40, 2)).toEqual({ from: 2, to: 4 });
        expect(shortenedVerses(2, 40, 20)).toEqual({ from: 20, to: 22 });
        expect(shortenedVerses(2, 40, 40)).toEqual({ from: 38, to: 40 });
    });
});
