import { getWordTimingsUrl } from '@/utils/audioUrls';

/** Start (ms) of every displayed word in a verse's audio, in getWordSegments order. */
type VerseWordStarts = number[];
type ReciterWordTimings = Record<string, VerseWordStarts>;

// One download per reciter; a reciter without a timing file (404, or the web app's index.html) stays null, a failed fetch is retried
const cache = new Map<string, Promise<ReciterWordTimings | null>>();

const loadReciterTimings = (reciterId: string): Promise<ReciterWordTimings | null> => {
    let pending = cache.get(reciterId);
    if (!pending) {
        pending = fetch(getWordTimingsUrl(reciterId))
            .then(async response => {
                if (response.ok) return await response.json().catch(() => null) as ReciterWordTimings | null;
                // Only a missing file is permanent; a server error may clear up, so let the next call retry
                if (response.status !== 404) cache.delete(reciterId);
                return null;
            })
            .catch(() => {
                // Offline or timed out: do not remember the failure
                cache.delete(reciterId);
                return null;
            });
        cache.set(reciterId, pending);
    }
    return pending;
};

/** When each word starts in this reciter's recording of the verse; null if the reciter has no word timings. */
export const getVerseWordStarts = async (reciterId: string, surahNumber: number, verseNumber: number): Promise<VerseWordStarts | null> => {
    const timings = await loadReciterTimings(reciterId);
    return timings?.[`${surahNumber}:${verseNumber}`] ?? null;
};

/** Index of the word being recited at `positionMs`: the last word that has started (the first one before any has). */
export const getActiveWordIndex = (starts: VerseWordStarts, positionMs: number): number => {
    let index = 0;
    for (let i = 1; i < starts.length && starts[i] <= positionMs; i++) index = i;
    return index;
};
