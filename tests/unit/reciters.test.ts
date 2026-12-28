jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/theme', () => ({
    AUDIO_FILE_FORMAT: (surah: number, verse: number) => `${String(surah).padStart(3, '0')}${String(verse).padStart(3, '0')}.mp3`,
}));

import { AVAILABLE_RECITERS, DEFAULT_RECITER_ID, KURAN360_COUNTERPART, getReciter, hasContinuousPageAudio } from '../../src/constants/reciters';
import { getPageAudioOffsetsUrl, getPageAudioUrl, getSurahAudioTimingsUrl, getSurahAudioUrl, getVerseAudioUrl } from '../../src/utils/audioUrls';
import { getPageVerseIndex, getPageVerseStarts } from '../../src/utils/pageAudio';

describe('reciters', () => {
    it('has unique ids and a default that exists', () => {
        const ids = AVAILABLE_RECITERS.map(r => r.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).toContain(DEFAULT_RECITER_ID);
    });

    it('falls back to the default reciter for an unknown id', () => {
        expect(getReciter('gone').id).toBe(DEFAULT_RECITER_ID);
    });

    it('maps EveryAyah reciters only to kuran360.com reciters', () => {
        for (const [from, to] of Object.entries(KURAN360_COUNTERPART)) {
            expect(getReciter(from).source).toBe('everyayah');
            expect(AVAILABLE_RECITERS.find(r => r.id === to)?.source).toBe('kuran360');
        }
    });
});

describe('getVerseAudioUrl', () => {
    it('builds kuran360.com URLs from a folder name', () => {
        expect(getVerseAudioUrl(2, 255, 'sudais_all_verse')).toBe('https://kuran360.com/sudais_all_verse/002255.mp3');
    });

    it('uses an absolute folder URL as is', () => {
        expect(getVerseAudioUrl(1, 1, getReciter('ea_alafasy').folder)).toBe('https://everyayah.com/data/Alafasy_128kbps/001001.mp3');
    });
});

describe('page audio', () => {
    it('is offered by the EveryAyah reciters with page files, not Yasser', () => {
        expect(getReciter('ea_alafasy').pageAudioFolder).toBe('https://everyayah.com/data/Alafasy_128kbps');
        expect(getReciter('ea_maher').pageAudioFolder).toBe('https://everyayah.com/data/Maher_AlMuaiqly_64kbps');
        expect(getReciter('ea_yasser').pageAudioFolder).toBeUndefined();
        expect(AVAILABLE_RECITERS.filter(r => r.source === 'kuran360').every(r => !r.pageAudioFolder)).toBe(true);
    });

    it('builds page file URLs with three-digit page numbers', () => {
        const folder = getReciter('ea_sudais').pageAudioFolder!;
        expect(getPageAudioUrl(7, folder)).toBe('https://everyayah.com/data/Abdurrahmaan_As-Sudais_192kbps/PageMp3s/Page007.mp3');
        expect(getPageAudioUrl(604, folder)).toBe('https://everyayah.com/data/Abdurrahmaan_As-Sudais_192kbps/PageMp3s/Page604.mp3');
    });

    it('plays the site\'s copy of the pages EveryAyah has in mixed formats', () => {
        const folder = getReciter('ea_maher').pageAudioFolder!;
        expect(getPageAudioUrl(12, folder)).toBe('https://kuran360.com/audio/pages/Maher_AlMuaiqly_64kbps/Page012.mp3');
        expect(getPageAudioUrl(13, folder)).toBe('https://everyayah.com/data/Maher_AlMuaiqly_64kbps/PageMp3s/Page013.mp3');
        expect(getPageAudioUrl(461, getReciter('ea_husary').pageAudioFolder!)).toBe('https://kuran360.com/audio/pages/Husary_128kbps/Page461.mp3');
    });

    it('fetches verse offsets from kuran360.com on native', () => {
        expect(getPageAudioOffsetsUrl(getReciter('ea_ghamdi').pageAudioFolder!)).toBe('https://kuran360.com/pageAudio/Ghamadi_40kbps.json');
    });

    it('has an offsets file for every page folder, one entry per page with one share per verse', () => {
        const fs = require('fs');
        const path = require('path');
        const { pages } = require('../../src/data/pageMapping.json') as { pages: Record<string, [number, number, number][]> };
        for (const reciter of AVAILABLE_RECITERS.filter(r => r.pageAudioFolder)) {
            const file = path.join(__dirname, '../../public/pageAudio', `${reciter.pageAudioFolder!.split('/').pop()}.json`);
            const shares = JSON.parse(fs.readFileSync(file, 'utf8')) as (number[] | null)[];
            expect(shares).toHaveLength(604);
            shares.forEach((page, i) => {
                if (!page) return;
                const verseCount = pages[String(i + 1)].reduce((n, [, from, to]) => n + to - from + 1, 0);
                expect(page).toHaveLength(verseCount);
            });
        }
    });
});

describe('page verse timing', () => {
    it('turns shares into start times and finds the verse being read', () => {
        const starts = getPageVerseStarts([2500, 2500, 5000], 60000);
        expect(starts).toEqual([0, 15000, 30000]);
        expect(getPageVerseIndex(starts, 0)).toBe(0);
        expect(getPageVerseIndex(starts, 14999)).toBe(0);
        expect(getPageVerseIndex(starts, 15000)).toBe(1);
        expect(getPageVerseIndex(starts, 59000)).toBe(2);
    });

    it('scales shares that do not add up exactly (rounding)', () => {
        expect(getPageVerseStarts([3333, 3333, 3333], 9999)).toEqual([0, 3333, 6666]);
    });
});

describe('surah audio', () => {
    it('reads Yasser\'s pages from his surah files', () => {
        const yasser = getReciter('ea_yasser');
        expect(hasContinuousPageAudio(yasser)).toBe(true);
        expect(hasContinuousPageAudio(getReciter('yasser'))).toBe(false);
        expect(getSurahAudioUrl(2, yasser.surahAudio!.baseUrl)).toBe('https://download.quranicaudio.com/quran/yasser_ad-dussary/002.mp3');
        expect(getSurahAudioTimingsUrl(yasser.surahAudio!.timingsFile)).toBe('https://kuran360.com/surahAudio/ea_yasser.json');
    });

    it('has a timings file for every surah audio reciter: verse starts from 0, rising, then the end', () => {
        const fs = require('fs');
        const path = require('path');
        const { getSurahVerseCount } = require('../../src/data/pageMapping');
        for (const reciter of AVAILABLE_RECITERS.filter(r => r.surahAudio)) {
            const file = path.join(__dirname, '../../public/surahAudio', `${reciter.surahAudio!.timingsFile}.json`);
            const timings = JSON.parse(fs.readFileSync(file, 'utf8')) as (number[] | null)[];
            expect(timings).toHaveLength(114);
            expect(timings.filter(Boolean).length).toBeGreaterThan(100);
            timings.forEach((values, i) => {
                if (!values) return;
                expect(values).toHaveLength(getSurahVerseCount(i + 1) + 1);
                expect(values[0]).toBe(0);
                values.slice(1).forEach((value, j) => expect(value).toBeGreaterThan(values[j]));
            });
        }
    });
});
