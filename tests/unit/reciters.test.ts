jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/theme', () => ({
    AUDIO_FILE_FORMAT: (surah: number, verse: number) => `${String(surah).padStart(3, '0')}${String(verse).padStart(3, '0')}.mp3`,
}));

import { AVAILABLE_RECITERS, DEFAULT_RECITER_ID, KURAN360_COUNTERPART, getReciter } from '../../src/constants/reciters';
import { getVerseAudioUrl } from '../../src/utils/audioUrls';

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
