import { getPageAudioOffsetsUrl } from '@/utils/audioUrls';

/** Per page: each verse's share of the page file, or null where the verse files don't match the page recording */
type PageShares = (number[] | null)[];

// One download per page folder; a missing file stays null, a failed fetch is retried on the next call
const cache = new Map<string, Promise<PageShares | null>>();

const loadShares = (pageAudioFolder: string): Promise<PageShares | null> => {
    let pending = cache.get(pageAudioFolder);
    if (!pending) {
        pending = fetch(getPageAudioOffsetsUrl(pageAudioFolder))
            .then(async response => {
                if (response.ok) return await response.json().catch(() => null) as PageShares | null;
                if (response.status !== 404) cache.delete(pageAudioFolder);
                return null;
            })
            .catch(() => {
                cache.delete(pageAudioFolder);
                return null;
            });
        cache.set(pageAudioFolder, pending);
    }
    return pending;
};

/** Each verse's share of the page recording (see utils/pageAudio), or null when unknown for this page */
export const getPageVerseShares = async (pageAudioFolder: string, pageNumber: number, verseCount: number): Promise<number[] | null> => {
    const shares = (await loadShares(pageAudioFolder))?.[pageNumber - 1];
    // Built for another verse split of the page: better no highlight than a wrong one
    return shares && shares.length === verseCount ? shares : null;
};
