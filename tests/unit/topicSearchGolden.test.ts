/**
 * The MCP server (server/mcp/topics.go) has the topic ranking once more, without the embeddings. Both must return what
 * server/mcp/testdata/topics.golden.json holds: this test checks the app's side, `go test` in server/mcp the other.
 * After a wanted change here, make the same change in topics.go and write the file again:
 *
 *   UPDATE_GOLDEN=1 npx jest topicSearchGolden && (cd server/mcp && go test ./...)
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { buildKeywordIndex, buildTagIndex, KEYWORD_MEALS, keywordScores, rankTopics, tagScores } from '@/utils/topicSearch';
import { foldText } from '@/utils/verseSearch';
import topicTags from '@/data/topicTags.json';
import questions from '../../scripts/topic-models/questions.json';

const GOLDEN = join(__dirname, '../../server/mcp/testdata/topics.golden.json');
/** Words whose letters fold or lowercase in their own way, filler words, synonyms, and nothing to find */
const MORE_QUERIES = [
    'İYİLİK', 'ISRAF', 'gıybet etmek', 'içki nedir', 'nasıl', 'örtünmek', 'hz. İsa\'nın doğumu', 'rüzgâr', 'şükür, sabır', 'xyz', '', 've bir',
    'cehennem azabından korunmak için ne yapmalı', 'namaz',
];

it('ranks topics as the MCP server does', () => {
    const verses: any[] = Object.values(JSON.parse(readFileSync(join(__dirname, '../../public/allVerses.json'), 'utf8')));
    verses.sort((a, b) => a.surah_number - b.surah_number || a.verse_number - b.verse_number);
    const keywords = buildKeywordIndex(verses.map(v => KEYWORD_MEALS.map(meal => v.translations[meal]).filter(Boolean).join(' ')));
    const tags = buildTagIndex(verses.map(v => (topicTags as Record<string, string[]>)[v.surah_number]?.[v.verse_number - 1] ?? ''));
    const noEmbeddings = new Float32Array(verses.length);

    const results = Object.fromEntries([...questions.map(q => q.query), ...MORE_QUERIES].map(query => [
        query,
        rankTopics(noEmbeddings, keywordScores(keywords, query), tagScores(tags, query), { limit: 50 })
            .map(({ verse }) => `${verses[verse].surah_number}:${verses[verse].verse_number}`).join(' '),
    ]));
    const folded = Object.fromEntries(Object.keys(results).map(query => [query, foldText(query)]));
    const golden = { meals: KEYWORD_MEALS, results, folded };
    if (process.env.UPDATE_GOLDEN) writeFileSync(GOLDEN, `${JSON.stringify(golden, null, 1)}\n`);
    expect(golden).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
});
