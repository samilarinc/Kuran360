import {
    bestMatchingTranslation,
    buildKeywordIndex,
    denseScores,
    keywordScores,
    rankTopics,
    stemWords,
} from '@/utils/topicSearch';

/** Enough verses that a word in one or two of them is not counted as common */
const docs = (...first: string[]) => [...first, ...Array.from({ length: 60 - first.length }, () => 'dolgu yazısı')];

describe('stemming', () => {
    it('lowercases the Turkish way, drops short words and punctuation, and cuts to five letters', () => {
        expect(stemWords('İYİLİK, ve IŞIKLAR! 12 o')).toEqual(['iyili', 'ışıkl']);
    });
});

describe('the translation a result shows', () => {
    const translations = { A: 'deniz kenarı', B: 'denizlerde büyük gemiler', C: 'gemiler denizde' };

    it('is the one with the most query words, the earlier one on a tie', () => {
        expect(bestMatchingTranslation(translations, 'deniz gemiler', ['A', 'B', 'C'])).toBe('B');
        expect(bestMatchingTranslation(translations, 'deniz gemiler', ['C', 'B'])).toBe('C');
    });

    it('is none without a match or without translations', () => {
        expect(bestMatchingTranslation(translations, 'orman', ['A', 'B', 'missing'])).toBeNull();
        expect(bestMatchingTranslation(undefined, 'deniz', ['A'])).toBeNull();
    });
});

describe('keyword scores', () => {
    const index = buildKeywordIndex(docs('denizler ve gemiler', 'deniz deniz', 'gemi uzaklarda bekleyen kalabalık yolcular limanda'));

    it('finds words with other suffixes, more often and in shorter verses scoring higher', () => {
        const scores = keywordScores(index, 'denizde');
        expect([...scores.keys()]).toEqual([0, 1]);
        expect(scores.get(1)!).toBeGreaterThan(scores.get(0)!);
    });

    it('adds up the words of the query, counting a repeated one once', () => {
        const both = keywordScores(index, 'deniz gemiler');
        expect(both.get(0)).toBeCloseTo(keywordScores(index, 'deniz').get(0)! + keywordScores(index, 'gemiler').get(0)!);
        expect(keywordScores(index, 'deniz deniz')).toEqual(keywordScores(index, 'deniz'));
    });

    it('ignores words that are everywhere or nowhere', () => {
        expect(keywordScores(index, 'dolgu').size).toBe(0);
        expect(keywordScores(index, 'orman').size).toBe(0);
        expect(keywordScores(buildKeywordIndex([]), 'deniz').size).toBe(0);
    });
});

describe('similarity', () => {
    it('is the scaled product of the query with every verse', () => {
        const index = { vectors: new Int8Array([100, 0, 0, -100, 60, 80]), dim: 2, count: 3, scale: 0.01 };
        const scores = denseScores(index, new Float32Array([1, 0]));
        expect([...scores].map(score => Math.round(score * 100) / 100)).toEqual([1, 0, 0.6]);
    });
});

describe('ranking', () => {
    const dense = (...scores: number[]) => new Float32Array(scores);

    it('puts verses both found first and says how much to trust each', () => {
        const ranking = rankTopics(dense(0.86, 0.84, 0.84, 0.5), new Map([[2, 3], [3, 1]]));
        expect(ranking[0]).toEqual({ verse: 2, level: 'strong' });
        expect(Object.fromEntries(ranking.map(match => [match.verse, match.level])))
            .toEqual({ 0: 'strong', 1: 'related', 2: 'strong', 3: 'keyword' });
    });

    it('leaves out verses too far in meaning', () => {
        expect(rankTopics(dense(0.82, 0.5), new Map())).toEqual([]);
        expect(rankTopics(dense(0.9, 0.86, 0.88), new Map()).map(match => match.verse)).toEqual([0, 2]);
    });

    it('gives no more than asked', () => {
        const keyword = new Map(Array.from({ length: 80 }, (_, i) => [i, 80 - i] as const));
        expect(rankTopics(dense(), keyword)).toHaveLength(30);
        expect(rankTopics(dense(), keyword, { limit: 2 }).map(match => match.verse)).toEqual([0, 1]);
    });
});
