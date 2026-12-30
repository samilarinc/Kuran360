import {
    RepeatPlan, RepeatPosition, getFirstRepeatPosition, getJumpPosition, getNextRepeatPosition, getSkipBackPosition,
    getSkipForwardPosition, isSingleListen, normalizeRepeatPlan, getPositionInChangedPlan,
} from '@/utils/repeatSequence';

const plan = (overrides: Partial<RepeatPlan> = {}): RepeatPlan => ({ start: 5, end: 7, perVerse: 1, rangeCycles: 1, gapMs: 0, ...overrides });

/** Every position a plan plays, in order (capped for "until stopped" plans) */
const sequence = (p: RepeatPlan, limit = 100) => {
    const out: RepeatPosition[] = [];
    let position: RepeatPosition | null = getFirstRepeatPosition(p);
    while (position && out.length < limit) {
        out.push(position);
        position = getNextRepeatPosition(p, position);
    }
    return out;
};
const verses = (p: RepeatPlan, limit?: number) => sequence(p, limit).map(pos => pos.verse);

describe('getNextRepeatPosition', () => {
    it('plays the range once', () => {
        expect(verses(plan())).toEqual([5, 6, 7]);
    });

    it('plays each verse perVerse times in a row', () => {
        expect(verses(plan({ perVerse: 3 }))).toEqual([5, 5, 5, 6, 6, 6, 7, 7, 7]);
        expect(sequence(plan({ perVerse: 2 })).map(pos => pos.repeat)).toEqual([1, 2, 1, 2, 1, 2]);
    });

    it('goes over the whole range rangeCycles times', () => {
        expect(verses(plan({ rangeCycles: 2 }))).toEqual([5, 6, 7, 5, 6, 7]);
        expect(sequence(plan({ rangeCycles: 2 })).map(pos => pos.cycle)).toEqual([1, 1, 1, 2, 2, 2]);
    });

    it('combines per-verse repeats and rounds', () => {
        expect(verses(plan({ start: 1, end: 2, perVerse: 2, rangeCycles: 2 }))).toEqual([1, 1, 2, 2, 1, 1, 2, 2]);
    });

    it('repeats a single verse', () => {
        expect(verses(plan({ start: 3, end: 3, perVerse: 4 }))).toEqual([3, 3, 3, 3]);
        expect(verses(plan({ start: 3, end: 3, rangeCycles: 3 }))).toEqual([3, 3, 3]);
    });

    it('never ends with rangeCycles 0', () => {
        const positions = sequence(plan({ rangeCycles: 0 }), 30);
        expect(positions).toHaveLength(30);
        expect(positions[29]).toEqual({ verse: 7, repeat: 1, cycle: 10 });
    });

    it('ends after the last play', () => {
        expect(getNextRepeatPosition(plan({ perVerse: 2 }), { verse: 7, repeat: 2, cycle: 1 })).toBeNull();
    });
});

describe('lock screen steps', () => {
    it('next skips the remaining plays of the verse', () => {
        expect(getSkipForwardPosition(plan({ perVerse: 3 }), { verse: 5, repeat: 1, cycle: 1 })).toEqual({ verse: 6, repeat: 1, cycle: 1 });
    });

    it('next at the range end starts the next round, or the last round over', () => {
        expect(getSkipForwardPosition(plan({ rangeCycles: 2 }), { verse: 7, repeat: 1, cycle: 1 })).toEqual({ verse: 5, repeat: 1, cycle: 2 });
        expect(getSkipForwardPosition(plan({ rangeCycles: 2 }), { verse: 7, repeat: 1, cycle: 2 })).toEqual({ verse: 5, repeat: 1, cycle: 2 });
    });

    it('previous stays within the range', () => {
        expect(getSkipBackPosition(plan(), { verse: 6, repeat: 1, cycle: 1 })).toEqual({ verse: 5, repeat: 1, cycle: 1 });
        expect(getSkipBackPosition(plan(), { verse: 5, repeat: 1, cycle: 1 })).toBeNull();
    });
});

describe('getJumpPosition', () => {
    it('keeps the round for a verse inside the range and ends outside it', () => {
        expect(getJumpPosition(plan(), { verse: 5, repeat: 2, cycle: 3 }, 7)).toEqual({ verse: 7, repeat: 1, cycle: 3 });
        expect(getJumpPosition(plan(), { verse: 5, repeat: 1, cycle: 1 }, 8)).toBeNull();
        expect(getJumpPosition(plan(), { verse: 5, repeat: 1, cycle: 1 }, 4)).toBeNull();
    });
});

describe('normalizeRepeatPlan', () => {
    it('clamps the range into the surah with start ≤ end', () => {
        expect(normalizeRepeatPlan(plan({ start: 0, end: 300 }), 286)).toMatchObject({ start: 1, end: 286 });
        expect(normalizeRepeatPlan(plan({ start: 10, end: 4 }), 286)).toMatchObject({ start: 10, end: 10 });
        expect(normalizeRepeatPlan(plan({ start: 9, end: 9 }), 7)).toMatchObject({ start: 7, end: 7 });
    });

    it('clamps the counts and reads Infinity as until stopped', () => {
        expect(normalizeRepeatPlan(plan({ perVerse: 0, rangeCycles: 50, gapMs: -5 }), 7)).toMatchObject({ perVerse: 1, rangeCycles: 20, gapMs: 0 });
        expect(normalizeRepeatPlan(plan({ rangeCycles: Infinity }), 7).rangeCycles).toBe(0);
        expect(normalizeRepeatPlan(plan({ rangeCycles: 0 }), 7).rangeCycles).toBe(0);
    });
});

it('tells a one-off listen from a repeat', () => {
    expect(isSingleListen(plan({ start: 2, end: 2 }))).toBe(true);
    expect(isSingleListen(plan({ start: 2, end: 2, perVerse: 2 }))).toBe(false);
    expect(isSingleListen(plan())).toBe(true);
    expect(isSingleListen(plan({ rangeCycles: 2 }))).toBe(false);
    expect(isSingleListen(plan({ rangeCycles: 0 }))).toBe(false);
});

describe('changing a running plan', () => {
    const running = { start: 285, end: 286, perVerse: 3, rangeCycles: 2, gapMs: 0 };

    it('goes on with the verse being read, within the new counts', () => {
        expect(getPositionInChangedPlan(running, { verse: 286, repeat: 5, cycle: 4 })).toEqual({ verse: 286, repeat: 3, cycle: 2 });
        expect(getPositionInChangedPlan({ ...running, perVerse: 10, rangeCycles: 0 }, { verse: 285, repeat: 2, cycle: 9 })).toEqual({ verse: 285, repeat: 2, cycle: 9 });
    });

    it('starts over when the verse is no longer among them', () => {
        expect(getPositionInChangedPlan({ ...running, end: 285 }, { verse: 286, repeat: 1, cycle: 1 })).toBeNull();
    });
});
