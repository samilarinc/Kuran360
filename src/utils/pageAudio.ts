/**
 * Verse timing inside a whole-page recording. Each page's entry in public/pageAudio/<folder>.json gives every verse's
 * share of the page file (in 1/PAGE_SHARE_SCALE, see scripts/build_page_audio_offsets.py); the player knows the
 * file's duration, so the shares become start times.
 */
export const PAGE_SHARE_SCALE = 10000;

/** Start (ms) of each verse of the page, in page order */
export const getPageVerseStarts = (shares: number[], durationMs: number): number[] => {
    const total = shares.reduce((sum, share) => sum + share, 0) || PAGE_SHARE_SCALE;
    const starts: number[] = [];
    let elapsed = 0;
    for (const share of shares) {
        starts.push((elapsed / total) * durationMs);
        elapsed += share;
    }
    return starts;
};

/** Index of the verse being read at `positionMs`: the last one that has started */
export const getPageVerseIndex = (starts: number[], positionMs: number): number => {
    let index = 0;
    for (let i = 1; i < starts.length && starts[i] <= positionMs; i++) index = i;
    return index;
};

/**
 * The verse a previous/next press goes to in a file holding several verses, as an index into their starts; -1 and
 * starts.length are the verses before and after the file. "Previous" restarts a verse read for longer than `restartAfterMs`.
 */
export const getVerseStepIndex = (starts: number[], positionMs: number, command: 'previous' | 'next', restartAfterMs: number): number => {
    const index = getPageVerseIndex(starts, positionMs);
    if (command === 'next') return index + 1;
    return positionMs - starts[index] > restartAfterMs ? index : index - 1;
};

/** How close to a verse's end a recording may break off with that verse still counting as read */
const BREAK_TAIL_MS = 1000;

/** The verse to go on from when the file breaks off at `positionMs`: the one being read, or the next when it was all but over. */
export const getVerseIndexAfterBreak = (starts: number[], positionMs: number): number =>
    getPageVerseIndex(starts, positionMs + BREAK_TAIL_MS);
