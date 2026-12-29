import { getSurahVerseCount } from '@/data/pageMapping';
import topicTags from '@/data/topicTags.json';

it('has tags for every verse', () => {
    const tags: Record<string, string[]> = topicTags;
    const surahs = Array.from({ length: 114 }, (_, i) => i + 1);
    expect(surahs.map(surah => tags[surah].length)).toEqual(surahs.map(getSurahVerseCount));
    expect(Object.values(tags).flat().filter(tag => !tag.trim())).toEqual([]);
});
