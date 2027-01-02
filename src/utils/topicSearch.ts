/**
 * Ranking for the topic search: embedding similarity (multilingual-e5-small vectors, averaged over
 * many translations and stored as int8) combined with a keyword score and with each verse's topic tags
 * (data/topicTags.json), so both "sabır" and a topic described in other words find their verses. Pure
 * functions; the model and data live in services/topicSearch.ts.
 * server/mcp/topics.go is this ranking without the embeddings. Change both: tests/unit/topicSearchGolden.test.ts says how.
 */
import searchWords from '@/data/topicSearchWords.json';

/** Translations the keyword index is built from (the embeddings average many more). */
export const KEYWORD_MEALS = [
    'Diyanet İşleri Meali (Yeni)',
    'Ali Bulaç Meali',
    'Süleyman Ateş Meali',
    'Elmalılı Hamdi Yazır Meali',
];

/** A dense hit must be at least this similar; with e5 unrelated queries top out around 0.81. */
export const MIN_DENSE_SCORE = 0.83;
/** Dense hits at least this similar count as a strong match on their own. */
export const STRONG_DENSE_SCORE = 0.85;
/** ...and within this of the best hit, so results stay a tight set instead of a long tail. */
export const DENSE_WINDOW = 0.03;
/** Query words found in more than this share of verses ("ve", "yapmak") say nothing about the topic. */
const COMMON_WORD_SHARE = 0.05;
const STEM_LENGTH = 5;
const RRF_K = 60;
const CANDIDATES = 50;
/** The tags say outright what a verse is about, so their ranking counts double. */
const TAG_WEIGHT = 2;
/** Verses whose tags match this much worse than the best one are left out. */
const TAG_WINDOW = 0.35;
/** A verse that also has a synonym of the query among its tags is more likely about it. */
const SYNONYM_WEIGHT = 0.6;

export interface DenseIndex {
    /** count × dim int8 values; row i is verse i in Qur'an order. */
    vectors: Int8Array;
    dim: number;
    count: number;
    scale: number;
}

export interface KeywordIndex {
    postings: Map<string, [verse: number, count: number][]>;
    docLength: number[];
    averageLength: number;
    size: number;
}

/** Lowercased words of 3+ letters cut to a 5-letter stem, so Turkish suffixes still match. */
export const stemWords = (text: string): string[] =>
    text
        .toLocaleLowerCase('tr')
        .replace(/[^\p{L}\s]/gu, ' ')
        .split(/\s+/)
        .filter(word => word.length > 2)
        .map(word => word.slice(0, STEM_LENGTH));

/**
 * The translation that contains the most of the query's topical words, so a result shows the meal the
 * keyword match came from. Ties go to the earlier name in `names`; null when no translation has any.
 */
export const bestMatchingTranslation = (
    translations: Record<string, string> | undefined,
    query: string,
    names: string[],
): string | null => {
    const queryStems = new Set(stemWords(query));
    let best: string | null = null;
    let bestCount = 0;
    for (const name of names) {
        const text = translations?.[name];
        if (!text) continue;
        const stems = new Set(stemWords(text));
        let count = 0;
        queryStems.forEach(stem => {
            if (stems.has(stem)) count++;
        });
        if (count > bestCount) {
            best = name;
            bestCount = count;
        }
    }
    return best;
};

export const buildKeywordIndex = (docs: string[]): KeywordIndex => {
    const postings: KeywordIndex['postings'] = new Map();
    const docLength: number[] = [];
    docs.forEach((doc, verse) => {
        const stems = stemWords(doc);
        docLength.push(stems.length);
        const counts = new Map<string, number>();
        for (const stem of stems) counts.set(stem, (counts.get(stem) ?? 0) + 1);
        counts.forEach((count, stem) => {
            const list = postings.get(stem);
            if (list) list.push([verse, count]);
            else postings.set(stem, [[verse, count]]);
        });
    });
    const total = docLength.reduce((sum, length) => sum + length, 0);
    return { postings, docLength, averageLength: total / Math.max(1, docs.length), size: docs.length };
};

/** BM25 score per verse for the query's topical words. */
export const keywordScores = (index: KeywordIndex, query: string): Map<number, number> => {
    const scores = new Map<number, number>();
    for (const stem of new Set(stemWords(`${topicOf(query)} ${inOtherWords(topicOf(query)) ?? ''}`))) {
        const list = index.postings.get(stem);
        if (!list || list.length > index.size * COMMON_WORD_SHARE) continue;
        const idf = Math.log(1 + (index.size - list.length + 0.5) / (list.length + 0.5));
        for (const [verse, count] of list) {
            const lengthNorm = 0.25 + (0.75 * index.docLength[verse]) / index.averageLength;
            const score = (idf * count * 2.2) / (count + 1.2 * lengthNorm);
            scores.set(verse, (scores.get(verse) ?? 0) + score);
        }
    }
    return scores;
};

/** Tag words → the verses that have them, and each verse's tags as words. */
export interface TagIndex {
    words: Map<string, Set<number>>;
    tags: string[][][];
}

/** Words that turn any topic into an action or a question ("dedikodu yapmak", "abdest nasıl alınır"). */
const FILLER_WORDS = new Set(searchWords.fillers);

/** The query without filler words, unless it has nothing else. */
const topicOf = (query: string): string => {
    const words = query.split(/\s+/).filter(word => !FILLER_WORDS.has(word.toLocaleLowerCase('tr')));
    return words.length ? words.join(' ') : query;
};

/** Everyday words and the ones the translations use for the same thing. */
const SYNONYMS: string[][] = searchWords.synonyms;

/** The query with its words replaced by their synonyms; null when none has any. */
const inOtherWords = (query: string): string | null => {
    const words = query.toLocaleLowerCase('tr').split(/\s+/);
    const other = words.map(word => SYNONYMS.find(pair => pair.includes(word))?.find(synonym => synonym !== word) ?? word);
    return other.some((word, i) => word !== words[i]) ? other.join(' ') : null;
};

const HATS: Record<string, string> = { â: 'a', î: 'i', û: 'u' };

const tagWords = (text: string): string[] =>
    text
        .toLocaleLowerCase('tr')
        .replace(/[âîû]/g, letter => HATS[letter])
        .replace(/[^\p{L}\s]/gu, ' ')
        .split(/\s+/)
        .filter(word => word.length > 2);

/** `docs`: the comma-separated tags of each verse. */
export const buildTagIndex = (docs: string[]): TagIndex => {
    const words: TagIndex['words'] = new Map();
    const tags = docs.map(doc => doc.split(',').map(tagWords));
    tags.forEach((verseTags, verse) => verseTags.flat().forEach(word => {
        const verses = words.get(word);
        if (verses) verses.add(verse);
        else words.set(word, new Set([verse]));
    }));
    return { words, tags };
};

/**
 * 0-1: how alike two words are when only their endings may differ. The 5-letter stems of the keyword
 * index would take "dedikodu" for "dediklerini", and "yalnızlık" for the "yalnız" of many verses.
 */
const wordLikeness = (a: string, b: string): number => {
    const shorter = Math.min(a.length, b.length);
    let same = 0;
    while (same < shorter && a[same] === b[same]) same++;
    if (same < Math.min(4, shorter) || same < shorter - 2) return 0;
    const likeness = (same / Math.max(a.length, b.length)) ** 2;
    return likeness > 0.2 ? likeness : 0;
};

/** Score per verse: how well its best single tag covers the query's words, rare words counting more. */
const coverByTags = (index: TagIndex, query: string): Map<number, number> => {
    const size = index.tags.length;
    const queryWords = [...new Set(tagWords(query))];
    const candidates = new Set<number>();
    const matches = queryWords.map(queryWord => {
        const likeness = new Map<string, number>();
        const found = new Set<number>();
        index.words.forEach((verses, word) => {
            const value = wordLikeness(queryWord, word);
            if (value === 0) return;
            likeness.set(word, value);
            verses.forEach(verse => found.add(verse));
        });
        found.forEach(verse => candidates.add(verse));
        return { likeness, idf: Math.log(1 + (size - found.size + 0.5) / (found.size + 0.5)) };
    });

    const scores = new Map<number, number>();
    candidates.forEach(verse => {
        let score = 0;
        for (const tag of index.tags[verse]) {
            const covered = matches.reduce(
                (sum, { likeness, idf }) => sum + idf * Math.max(0, ...tag.map(word => likeness.get(word) ?? 0)), 0);
            const extraWords = Math.max(0, tag.length - queryWords.length);
            score = Math.max(score, covered / (1 + 0.15 * extraWords));
        }
        scores.set(verse, score);
    });
    return scores;
};

/** Verses whose tags are about the query's topic, in its own words or in synonyms. */
export const tagScores = (index: TagIndex, query: string): Map<number, number> => {
    const topic = topicOf(query);
    const scores = coverByTags(index, topic);
    const otherWords = inOtherWords(topic);
    if (otherWords !== null) {
        coverByTags(index, otherWords).forEach((score, verse) => {
            scores.set(verse, (scores.get(verse) ?? 0) + SYNONYM_WEIGHT * score);
        });
    }
    const best = Math.max(0, ...scores.values());
    return new Map([...scores].filter(([, score]) => score > 0 && score >= best * TAG_WINDOW));
};

/** Similarity of a normalized query vector to every verse. */
export const denseScores = (index: DenseIndex, query: Float32Array): Float32Array => {
    const scores = new Float32Array(index.count);
    const { vectors, dim } = index;
    for (let verse = 0; verse < index.count; verse++) {
        let sum = 0;
        const row = verse * dim;
        for (let k = 0; k < dim; k++) sum += vectors[row + k] * query[k];
        scores[verse] = sum * index.scale;
    }
    return scores;
};

const topBy = (entries: [number, number][], limit: number) =>
    entries.sort((a, b) => b[1] - a[1]).slice(0, limit).map(([verse]) => verse);

/**
 * How much to trust a hit: found in two of the three ways, or very close in meaning, is 'strong'; only
 * close in meaning or only by its tags is 'related'; a keyword match alone says the words occur but not
 * that the verse is about the topic.
 */
export type MatchLevel = 'strong' | 'related' | 'keyword';

export interface TopicMatch {
    /** Verse row, in Qur'an order. */
    verse: number;
    level: MatchLevel;
}

/** Verses best first: dense, keyword and tag rankings merged by reciprocal rank fusion. */
export const rankTopics = (
    dense: Float32Array,
    keyword: Map<number, number>,
    tags: Map<number, number>,
    { limit = 30, minScore = MIN_DENSE_SCORE, window = DENSE_WINDOW } = {},
): TopicMatch[] => {
    let best = -Infinity;
    for (const score of dense) if (score > best) best = score;
    const floor = Math.max(minScore, best - window);
    const denseHits: [number, number][] = [];
    dense.forEach((score, verse) => {
        if (score >= floor) denseHits.push([verse, score]);
    });

    const denseRanking = topBy(denseHits, CANDIDATES);
    const keywordRanking = topBy([...keyword], CANDIDATES);
    // Many verses share a tag, so the closest in meaning goes first among equal scores
    const tagRanking = topBy([...tags].sort(([a], [b]) => dense[b] - dense[a]), CANDIDATES);
    const inDense = new Set(denseRanking);
    const inKeyword = new Set(keywordRanking);
    const inTags = new Set(tagRanking);

    const fused = new Map<number, number>();
    for (const [ranking, weight] of [[denseRanking, 1], [keywordRanking, 1], [tagRanking, TAG_WEIGHT]] as const) {
        ranking.forEach((verse, position) => {
            fused.set(verse, (fused.get(verse) ?? 0) + weight / (RRF_K + position));
        });
    }
    return topBy([...fused], limit).map(verse => {
        const ways = [inDense, inKeyword, inTags].filter(found => found.has(verse)).length;
        const strong = ways > 1 || (inDense.has(verse) && dense[verse] >= STRONG_DENSE_SCORE);
        return { verse, level: strong ? 'strong' : inKeyword.has(verse) ? 'keyword' : 'related' };
    });
};
