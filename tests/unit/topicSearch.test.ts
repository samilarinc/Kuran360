import {
    bestMatchingTranslation,
    buildKeywordIndex,
    buildTagIndex,
    denseScores,
    keywordScores,
    rankTopics,
    stemWords,
    tagScores,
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

describe('tag scores', () => {
    const index = buildTagIndex([
        'dedikodu, gıybet', 'dediklerini yapmak', 'yalnız Allah, sabır', 'yalnızlık', 'uzun bir yalnızlık hikâyesi', 'rahmet', '',
    ]);
    const found = (query: string) => {
        const scores = tagScores(index, query);
        return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
    };

    it('looks at whole words, letting only the endings differ', () => {
        expect(found('dedikodular')).toEqual([0]);
        expect(found('hikaye')).toEqual([4]);
        expect(found('orman')).toEqual([]);
        expect(found('')).toEqual([]);
    });

    it('leaves out words that say nothing about the topic, unless there is nothing else', () => {
        expect(found('sabır nedir')).toEqual(found('sabır'));
        expect(found('yapmak')).toEqual([1]);
    });

    it('puts a verse that also has a synonym first', () => {
        const both = buildTagIndex(['dedikodu', 'gıybet, dedikodu', 'gıybet', 'rahmet', 'sabır', 'şükür', 'hac']);
        const scores = tagScores(both, 'Dedikodu yapmak');
        expect([...scores.keys()].sort((x, y) => scores.get(y)! - scores.get(x)!)).toEqual([1, 0, 2]);
    });

    it('puts the closest word first, and a tag of its own before a longer one', () => {
        expect(found('yalnızlık')).toEqual([3, 4, 2]);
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
        const ranking = rankTopics(dense(0.86, 0.84, 0.84, 0.5), new Map([[2, 3], [3, 1]]), new Map());
        expect(ranking[0]).toEqual({ verse: 2, level: 'strong' });
        expect(Object.fromEntries(ranking.map(match => [match.verse, match.level])))
            .toEqual({ 0: 'strong', 1: 'related', 2: 'strong', 3: 'keyword' });
    });

    it('counts the tags most, and trusts a verse found in two ways', () => {
        const ranking = rankTopics(dense(0.84, 0.5, 0.5), new Map([[1, 3]]), new Map([[2, 2], [0, 1]]));
        expect(ranking).toEqual([
            { verse: 0, level: 'strong' },
            { verse: 2, level: 'related' },
            { verse: 1, level: 'keyword' },
        ]);
    });

    it('orders verses with the same tag by meaning', () => {
        const ranking = rankTopics(dense(0.4, 0.6, 0.5), new Map(), new Map([[0, 1], [1, 1], [2, 1]]));
        expect(ranking.map(match => match.verse)).toEqual([1, 2, 0]);
    });

    it('leaves out verses too far in meaning', () => {
        expect(rankTopics(dense(0.82, 0.5), new Map(), new Map())).toEqual([]);
        expect(rankTopics(dense(0.9, 0.86, 0.88), new Map(), new Map()).map(match => match.verse)).toEqual([0, 2]);
    });

    it('gives no more than asked', () => {
        const keyword = new Map(Array.from({ length: 80 }, (_, i) => [i, 80 - i] as const));
        expect(rankTopics(dense(), keyword, new Map())).toHaveLength(30);
        expect(rankTopics(dense(), keyword, new Map(), { limit: 2 }).map(match => match.verse)).toEqual([0, 1]);
    });
});
