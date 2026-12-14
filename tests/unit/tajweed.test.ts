import { readFileSync } from 'fs';
import { join } from 'path';
import { getTajweedRuns, TajweedSpan, TAJWEED_GROUPS } from '@/utils/tajweed';

const spans: Record<string, TajweedSpan[]> = JSON.parse(readFileSync(join(__dirname, '../../public/tajweed.json'), 'utf8'));

// 112:1 as the app has it: no spaces in the source, words from getWordSegments
const IKHLAS_1 = 'قُلْهُوَاللّٰهُاَحَدٌۚ';
const IKHLAS_1_WORDS = ['قُلْ', 'هُوَ', 'اللّٰهُ', 'اَحَدٌۚ'];

describe('tajweed.json', () => {
    it('has sorted, non-overlapping spans with known groups', () => {
        for (const verseSpans of Object.values(spans)) {
            let lastEnd = 0;
            for (const [start, end, group] of verseSpans) {
                expect(start).toBeGreaterThanOrEqual(lastEnd);
                expect(end).toBeGreaterThan(start);
                expect(group).toBeLessThan(TAJWEED_GROUPS.length);
                lastEnd = end;
            }
        }
    });

    it('covers almost every verse', () => {
        expect(Object.keys(spans).length).toBeGreaterThan(6000);
    });
});

describe('getTajweedRuns', () => {
    it('colors the silent alif of Allah and the qalqalah of ahad in 112:1, word by word', () => {
        const runs = getTajweedRuns(IKHLAS_1, IKHLAS_1_WORDS, spans['112:1']);
        expect(runs.map(word => word.map(run => run.text).join(''))).toEqual(IKHLAS_1_WORDS);
        expect(runs[2]).toEqual([{ text: 'ا', group: 'silent' }, { text: 'للّٰهُ', group: null }]);
        expect(runs[3]).toEqual([{ text: 'اَحَ', group: null }, { text: 'دٌۚ', group: 'kalkale' }]);
    });

    it('leaves the natural med plain', () => {
        const [line] = getTajweedRuns('abc', ['abc'], [[0, 1, TAJWEED_GROUPS.indexOf('med')], [2, 3, TAJWEED_GROUPS.indexOf('uzunMed')]]);
        expect(line).toEqual([{ text: 'ab', group: null }, { text: 'c', group: 'uzunMed' }]);
    });

    it('leaves the spaces added between words uncolored in a spaced line', () => {
        const [line] = getTajweedRuns('abcd', ['ab cd'], [[1, 3, 0]]);
        expect(line).toEqual([
            { text: 'a', group: null },
            { text: 'b', group: 'gunne' },
            { text: ' ', group: null },
            { text: 'c', group: 'gunne' },
            { text: 'd', group: null },
        ]);
    });
});
