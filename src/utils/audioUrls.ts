import { Platform } from 'react-native';
import { AUDIO_FILE_FORMAT } from '@/theme';

export const DEFAULT_RECITER_FOLDER = 'sudais_all_verse';

/** Web serves the audio from its own origin; native apps and local dev builds (no audio files) fetch it from the site. */
const getAudioBaseUrl = (): string => {
    if (Platform.OS !== 'web' || __DEV__) return 'https://kuran360.com';
    const win = (globalThis as any).window;
    return win?.location ? `${win.location.protocol}//${win.location.host}` : 'http://localhost:8081';
};

/** A reciter folder given as an absolute URL lives on another host (EveryAyah) */
const isExternalFolder = (reciterFolder: string): boolean => /^https?:\/\//.test(reciterFolder);

/**
 * e.g. https://kuran360.com/sudais_all_verse/002255.mp3, or for an absolute folder URL
 * https://everyayah.com/data/Alafasy_128kbps/002255.mp3
 */
export const getVerseAudioUrl = (surahNumber: number, verseNumber: number, reciterFolder: string = DEFAULT_RECITER_FOLDER): string =>
    `${isExternalFolder(reciterFolder) ? reciterFolder : `${getAudioBaseUrl()}/${reciterFolder}`}/${AUDIO_FILE_FORMAT(surahNumber, verseNumber)}`;

/**
 * Word timing files (public/wordTimings/<reciterId>.json, see scripts/build_word_timings.py).
 * Web reads them from its own origin; native apps fetch them from the site.
 */
export const getWordTimingsUrl = (reciterId: string): string =>
    Platform.OS === 'web' ? `/wordTimings/${reciterId}.json` : `https://kuran360.com/wordTimings/${reciterId}.json`;

/**
 * EveryAyah's page files that change channels or sample rate midway: Chrome stops playing there. The site has them
 * re-encoded to one format (scripts/fix_page_audio.sh), with the same length, so the verse offsets still fit.
 */
const FIXED_PAGES: Record<string, number[]> = {
    Maher_AlMuaiqly_64kbps: [12, 51, 208, 221, 434, 580, 597, 598],
    Husary_128kbps: [461],
};

/** e.g. https://everyayah.com/data/Alafasy_128kbps/PageMp3s/Page050.mp3 for a reciter's pageAudioFolder */
export const getPageAudioUrl = (pageNumber: number, pageAudioFolder: string): string => {
    const file = `Page${String(pageNumber).padStart(3, '0')}.mp3`;
    const folder = pageAudioFolder.split('/').pop() ?? '';
    return FIXED_PAGES[folder]?.includes(pageNumber)
        ? `${getAudioBaseUrl()}/audio/pages/${folder}/${file}`
        : `${pageAudioFolder}/PageMp3s/${file}`;
};

/**
 * Where each verse starts in a reciter's page files (public/pageAudio/<folder name>.json, see
 * scripts/build_page_audio_offsets.py). Web reads them from its own origin; native apps fetch them from the site.
 */
export const getPageAudioOffsetsUrl = (pageAudioFolder: string): string => {
    const file = `pageAudio/${pageAudioFolder.split('/').pop()}.json`;
    return Platform.OS === 'web' ? `/${file}` : `https://kuran360.com/${file}`;
};

/** e.g. https://download.quranicaudio.com/quran/yasser_ad-dussary/002.mp3 for a reciter's surahAudio.baseUrl */
export const getSurahAudioUrl = (surahNumber: number, baseUrl: string): string =>
    `${baseUrl}/${String(surahNumber).padStart(3, '0')}.mp3`;

/**
 * Where each verse starts in a reciter's surah files (public/surahAudio/<timingsFile>.json, see
 * scripts/build_surah_audio_timings.py). Web reads them from its own origin; native apps fetch them from the site.
 */
export const getSurahAudioTimingsUrl = (timingsFile: string): string =>
    Platform.OS === 'web' ? `/surahAudio/${timingsFile}.json` : `https://kuran360.com/surahAudio/${timingsFile}.json`;
