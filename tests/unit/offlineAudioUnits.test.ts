import {
    APPROX_RECITER_BYTES, DOWNLOADABLE_RECITERS, downloadedBytes, formatAudioSize, juzOfVerse, localVersePath, parseUnitKey, parseVerseAudioUrl,
    parseVerseFileId, unitFileIds, unitFraction, unitKey, unitPageShare, unitSize, unitVerses, verseFileId,
    pageSurahFileIds,
} from '../../src/utils/offlineAudioUnits';

describe('offline audio units', () => {
    it('round-trips unit keys and rejects bad ones', () => {
        expect(unitKey({ kind: 'surah', number: 2 })).toBe('surah:2');
        expect(unitKey({ kind: 'all' })).toBe('all');
        expect(parseUnitKey('juz:30')).toEqual({ kind: 'juz', number: 30 });
        expect(parseUnitKey('all')).toEqual({ kind: 'all' });
        expect(parseUnitKey('juz:31')).toBeNull();
        expect(parseUnitKey('surah:0')).toBeNull();
        expect(parseUnitKey('page:3')).toBeNull();
    });

    it('builds and parses verse file ids', () => {
        expect(verseFileId(2, 255)).toBe('002255');
        expect(parseVerseFileId('114006')).toEqual([114, 6]);
        expect(parseVerseFileId('2255')).toBeNull();
    });

    it('lists the verses of a surah, a juz and the whole mushaf', () => {
        expect(unitVerses({ kind: 'surah', number: 1 })).toEqual([[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7]]);
        expect(unitVerses({ kind: 'surah', number: 2 })).toHaveLength(286);
        expect(unitVerses({ kind: 'all' })).toHaveLength(6236);

        const juz1 = unitVerses({ kind: 'juz', number: 1 });
        expect(juz1[0]).toEqual([1, 1]);
        expect(juz1[juz1.length - 1]).toEqual([2, 141]);
        const juz30 = unitVerses({ kind: 'juz', number: 30 });
        expect(juz30[0]).toEqual([78, 1]);
        expect(juz30[juz30.length - 1]).toEqual([114, 6]);
    });

    it('splits the mushaf into 30 juz with no verse left out or repeated', () => {
        const all = new Set<string>();
        let count = 0;
        for (let juz = 1; juz <= 30; juz++) {
            for (const id of unitFileIds({ kind: 'juz', number: juz })) { all.add(id); count++; }
        }
        expect(count).toBe(6236);
        expect(all.size).toBe(6236);
    });

    it('finds the juz of a verse, including juz that start mid-surah', () => {
        expect(juzOfVerse(2, 141)).toBe(1);
        expect(juzOfVerse(2, 142)).toBe(2);
        expect(juzOfVerse(114, 6)).toBe(30);
    });

    it('gives page shares that add up to the whole mushaf', () => {
        expect(unitPageShare({ kind: 'all' })).toBeCloseTo(1, 6);
        let sum = 0;
        for (let juz = 1; juz <= 30; juz++) sum += unitPageShare({ kind: 'juz', number: juz });
        expect(sum).toBeCloseTo(1, 6);
        // Al-Fatiha is page 1 alone
        expect(unitPageShare({ kind: 'surah', number: 1 })).toBeCloseTo(1 / 604, 9);
    });

    it('estimates sizes from the page share when no exact sizes exist', () => {
        const size = unitSize('ea_alafasy', { kind: 'surah', number: 1 }, {});
        expect(size.exact).toBe(false);
        expect(size.bytes).toBe(Math.round(APPROX_RECITER_BYTES.ea_alafasy / 604));
        expect(unitSize('ea_alafasy', { kind: 'all' }, {}).bytes).toBe(APPROX_RECITER_BYTES.ea_alafasy);
    });

    it('uses the exact sizes when they are built', () => {
        const surahs = Array.from({ length: 114 }, (_, i) => i + 1);
        const juz = Array.from({ length: 30 }, () => 10);
        const sizes = { ea_test: { surahs, juz } };
        expect(unitSize('ea_test', { kind: 'surah', number: 3 }, sizes)).toEqual({ bytes: 3, exact: true });
        expect(unitSize('ea_test', { kind: 'juz', number: 30 }, sizes)).toEqual({ bytes: 10, exact: true });
        expect(unitSize('ea_test', { kind: 'all' }, sizes).bytes).toBe((114 * 115) / 2);
    });

    it('has exact sizes for every downloadable reciter, close to the known totals', () => {
        for (const reciter of DOWNLOADABLE_RECITERS) {
            const size = unitSize(reciter.id, { kind: 'all' });
            expect(size.exact).toBe(true);
            expect(Math.abs(size.bytes - APPROX_RECITER_BYTES[reciter.id]) / APPROX_RECITER_BYTES[reciter.id]).toBeLessThan(0.05);
        }
    });

    it('measures what is downloaded', () => {
        const fatiha = new Set(unitFileIds({ kind: 'surah', number: 1 }));
        expect(unitFraction({ kind: 'surah', number: 1 }, fatiha)).toBe(1);
        expect(unitFraction({ kind: 'juz', number: 1 }, fatiha)).toBeCloseTo(7 / 148, 6);
        expect(downloadedBytes('ea_alafasy', fatiha)).toBe(unitSize('ea_alafasy', { kind: 'surah', number: 1 }).bytes);
        expect(downloadedBytes('ea_alafasy', new Set())).toBe(0);
    });

    it('maps EveryAyah URLs to reciters and local paths', () => {
        expect(parseVerseAudioUrl('https://everyayah.com/data/Alafasy_128kbps/002255.mp3')).toEqual({ reciterId: 'ea_alafasy', fileId: '002255' });
        expect(parseVerseAudioUrl('https://kuran360.com/sudais_all_verse/002255.mp3')).toBeNull();
        expect(parseVerseAudioUrl('https://everyayah.com/data/Alafasy_128kbps/PageMp3s/Page001.mp3')).toBeNull();
        expect(localVersePath('file:///docs/audio/', 'ea_alafasy', '002255')).toBe('file:///docs/audio/ea_alafasy/002255.mp3');
        expect(localVersePath('file:///docs/audio', 'ea_husary', '001001')).toBe('file:///docs/audio/ea_husary/001001.mp3');
    });

    it('formats sizes in MB below 1 GB and in GB above', () => {
        expect(formatAudioSize(412.4e6, 'en')).toEqual({ unit: 'mb', size: '412' });
        expect(formatAudioSize(2.94e9, 'en')).toEqual({ unit: 'gb', size: '2.9' });
        expect(formatAudioSize(4.26e6, 'en')).toEqual({ unit: 'mb', size: '4.3' });
    });
});

describe('pageSurahFileIds', () => {
    it('takes only the surah being read on a shared page', () => {
        const ids = pageSurahFileIds(440, 36, 1);
        expect(ids).toHaveLength(12);
        expect(ids[0]).toBe('036001');
        expect(pageSurahFileIds(440, 36, 11)).toEqual(['036011', '036012']);
    });
});
