import { getSurahAudioTimingsUrl } from '@/utils/audioUrls';

/** Per surah: [start of verse 1, ..., start of verse N, end] in ms, or null where the surah file has no timings */
type SurahTimings = (number[] | null)[];

/** Where each verse of a surah starts in its full-surah recording, and where the recitation ends */
export interface SurahVerseTimings {
    starts: number[];
    endMs: number;
}

// One download per timings file; a missing file stays null, a failed fetch is retried on the next call
const cache = new Map<string, Promise<SurahTimings | null>>();

const loadTimings = (timingsFile: string): Promise<SurahTimings | null> => {
    let pending = cache.get(timingsFile);
    if (!pending) {
        pending = fetch(getSurahAudioTimingsUrl(timingsFile))
            .then(async response => {
                if (response.ok) return await response.json().catch(() => null) as SurahTimings | null;
                if (response.status !== 404) cache.delete(timingsFile);
                return null;
            })
            .catch(() => {
                cache.delete(timingsFile);
                return null;
            });
        cache.set(timingsFile, pending);
    }
    return pending;
};

/** The surah's verse timings (see scripts/build_surah_audio_timings.py), or null when unknown for this surah */
export const getSurahVerseTimings = async (timingsFile: string, surahNumber: number, verseCount: number): Promise<SurahVerseTimings | null> => {
    const values = (await loadTimings(timingsFile))?.[surahNumber - 1];
    // Built for another verse split of the surah: better read verse by verse than highlight the wrong verse
    if (!values || values.length !== verseCount + 1) return null;
    return { starts: values.slice(0, -1), endMs: values[values.length - 1] };
};
