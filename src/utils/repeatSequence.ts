/**
 * Verse repeat (memorization) sequencing, kept free of audio code so it can be unit tested.
 * A plan plays each verse of start..end `perVerse` times in a row, then goes over the whole range
 * again until `rangeCycles` rounds are done (0 = until stopped).
 */

/** Limits of the repeat sheet's counters */
export const MAX_PER_VERSE = 20;
export const MAX_RANGE_CYCLES = 20;
/** rangeCycles value meaning "until stopped" (settings are stored as JSON, which has no Infinity) */
export const INFINITE_CYCLES = 0;
/** Silent pause choices between plays, in milliseconds */
export const REPEAT_GAP_OPTIONS_MS = [0, 1000, 2000, 3000, 5000] as const;

export interface RepeatPlan {
    start: number;
    end: number;
    perVerse: number;
    rangeCycles: number;
    gapMs: number;
}

/** Where a repeat session is: the verse playing, which play of that verse (1-based) and which round (1-based) */
export interface RepeatPosition {
    verse: number;
    repeat: number;
    cycle: number;
}

const clampInt = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.floor(Number.isFinite(value) ? value : min)));

/** Plan with every field brought into range; `verseCount` is the surah's last verse number. */
export const normalizeRepeatPlan = (plan: RepeatPlan, verseCount: number): RepeatPlan => {
    const last = Math.max(1, Math.floor(verseCount));
    const start = clampInt(plan.start, 1, last);
    const end = clampInt(plan.end, start, last);
    const rangeCycles = !Number.isFinite(plan.rangeCycles) || plan.rangeCycles <= INFINITE_CYCLES
        ? INFINITE_CYCLES
        : clampInt(plan.rangeCycles, 1, MAX_RANGE_CYCLES);
    return {
        start,
        end,
        perVerse: clampInt(plan.perVerse, 1, MAX_PER_VERSE),
        rangeCycles,
        gapMs: Math.max(0, Math.floor(plan.gapMs) || 0),
    };
};

export const isInfiniteCycles = (rangeCycles: number) => rangeCycles <= INFINITE_CYCLES;

/** First position of a plan */
export const getFirstRepeatPosition = (plan: RepeatPlan): RepeatPosition => ({ verse: plan.start, repeat: 1, cycle: 1 });

/** What plays after the current play finishes; null when the plan is complete. */
export const getNextRepeatPosition = (plan: RepeatPlan, position: RepeatPosition): RepeatPosition | null => {
    if (position.repeat < plan.perVerse) return { ...position, repeat: position.repeat + 1 };
    if (position.verse < plan.end) return { verse: position.verse + 1, repeat: 1, cycle: position.cycle };
    if (isInfiniteCycles(plan.rangeCycles) || position.cycle < plan.rangeCycles) {
        return { verse: plan.start, repeat: 1, cycle: position.cycle + 1 };
    }
    return null;
};

/**
 * "Next" from the lock screen: skips the remaining plays of this verse. At the very end of the
 * last round it goes back to the start of that round instead of ending the session.
 */
export const getSkipForwardPosition = (plan: RepeatPlan, position: RepeatPosition): RepeatPosition =>
    getNextRepeatPosition(plan, { ...position, repeat: plan.perVerse })
    ?? { verse: plan.start, repeat: 1, cycle: position.cycle };

/** "Previous" from the lock screen: the verse before within the range; null at the range start (restart instead). */
export const getSkipBackPosition = (plan: RepeatPlan, position: RepeatPosition): RepeatPosition | null =>
    position.verse > plan.start ? { verse: position.verse - 1, repeat: 1, cycle: position.cycle } : null;

/** Position after the user picks a verse to play: kept in the session when inside the range, otherwise null (session ends). */
export const getJumpPosition = (plan: RepeatPlan, position: RepeatPosition, verse: number): RepeatPosition | null =>
    verse >= plan.start && verse <= plan.end ? { verse, repeat: 1, cycle: position.cycle } : null;

/** The position in a changed plan of a running session: the same verse goes on; null when the plan leaves it out */
export const getPositionInChangedPlan = (plan: RepeatPlan, position: RepeatPosition): RepeatPosition | null =>
    position.verse >= plan.start && position.verse <= plan.end
        ? {
            verse: position.verse,
            repeat: Math.min(position.repeat, plan.perVerse),
            cycle: isInfiniteCycles(plan.rangeCycles) ? position.cycle : Math.min(position.cycle, plan.rangeCycles),
        }
        : null;

/** A verse or a range listened to once through: nothing repeats, so it needs no repeat status */
export const isSingleListen = (plan: RepeatPlan) =>
    plan.perVerse === 1 && plan.rangeCycles === 1;

/** A running repeat session as the UI sees it; `waiting` is true during the silent pause between plays */
export interface RepeatSession {
    surah: number;
    plan: RepeatPlan;
    position: RepeatPosition;
    waiting: boolean;
}
