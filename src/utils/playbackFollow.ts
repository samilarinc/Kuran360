/*
 * Keeps the follow-along (word highlight, auto-scroll) steady between the player's position reports.
 */

/** Longest stretch the position is carried on from the clock after a report; a stalled player stops sending them */
const MAX_EXTRAPOLATION_MS = 500;

export const extrapolatePosition = (reportedMs: number, sinceReportMs: number, rate: number): number =>
    reportedMs + Math.min(sinceReportMs, MAX_EXTRAPOLATION_MS) * rate;

/** A drop of up to `toleranceMs` is a late or imprecise report, not a seek: the position shown is kept */
export const steadyPosition = (shownMs: number, nextMs: number, toleranceMs: number): number =>
    nextMs < shownMs && shownMs - nextMs <= toleranceMs ? shownMs : nextMs;

/**
 * Where to scroll an item being recited, from its top within the viewport; null when it is wholly visible.
 * One taller than the viewport starts at the top, so its first words aren't above the screen.
 */
export const followAlignment = (top: number, height: number, viewHeight: number): 'start' | 'center' | null => {
    // Layout values are fractional
    if (top >= -1 && top + height <= viewHeight + 1) return null;
    return height > viewHeight ? 'start' : 'center';
};
