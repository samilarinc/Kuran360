/**
 * The "My Verses" list (verses memorized or read regularly) as it is stored and synced, free of React Native code so
 * it can be unit tested. Entries are keyed by their verse range, so the same passage added on two devices is one entry.
 */
export interface MyVersesEntry {
    surah: number;
    from: number;
    /** Equal to `from` for a single verse */
    to: number;
    /** The user's own name for it */
    name?: string;
    addedAt: number;
    /** When it was last added, renamed or removed; merging keeps the newer side */
    changedAt: number;
    /** Kept as a mark after removing, so another device's older copy does not bring it back */
    removed?: true;
}

export type MyVersesState = Record<string, MyVersesEntry>;

export type VerseRange = Pick<MyVersesEntry, 'surah' | 'from' | 'to'>;

export const myVersesId = ({ surah, from, to }: VerseRange) => `${surah}_${from}_${to}`;

export const MY_VERSES_NAME_MAX = 60;

const cleanName = (name: unknown) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MY_VERSES_NAME_MAX) : '');

/** Left out when empty: Firestore refuses undefined fields */
const nameField = (name: unknown) => {
    const cleaned = cleanName(name);
    return cleaned ? { name: cleaned } : {};
};

const isPositiveInt = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

/** The usable entries of a stored or synced copy, which can hold anything */
export const normalizeMyVerses = (value: unknown): MyVersesState => {
    const state: MyVersesState = {};
    if (!value || typeof value !== 'object') return state;
    for (const entry of Object.values(value as Record<string, Partial<MyVersesEntry> | null>)) {
        if (!entry || !isPositiveInt(entry.surah) || entry.surah > 114) continue;
        if (!isPositiveInt(entry.from) || !isPositiveInt(entry.to) || entry.to < entry.from) continue;
        if (!Number.isFinite(entry.addedAt) || !Number.isFinite(entry.changedAt)) continue;
        const { surah, from, to } = entry;
        state[myVersesId({ surah, from, to })] = {
            surah, from, to, addedAt: entry.addedAt!, changedAt: entry.changedAt!, ...nameField(entry.name), ...(entry.removed && { removed: true as const }),
        };
    }
    return state;
};

/** Every entry of both sides; one both have is taken from the side that changed it later, the account's on a tie */
export const mergeMyVerses = (local: MyVersesState, remote: MyVersesState): MyVersesState => {
    const merged = { ...local };
    for (const [id, entry] of Object.entries(remote)) {
        if (!merged[id] || entry.changedAt >= merged[id].changedAt) merged[id] = entry;
    }
    return merged;
};

/** The entries on the list, in the order they were added */
export const listMyVerses = (state: MyVersesState): MyVersesEntry[] =>
    Object.values(state)
        .filter(entry => !entry.removed)
        .sort((a, b) => a.addedAt - b.addedAt || a.surah - b.surah || a.from - b.from || a.to - b.to);

/** Always later than the entry's last change, even if the clock went back */
const stamp = (previous: MyVersesEntry | undefined, now: number) => Math.max(now, (previous?.changedAt ?? 0) + 1);

/** A passage already on the list only takes the new name, if one is given */
export const addToMyVerses = (state: MyVersesState, { surah, from, to }: VerseRange, now: number, name = ''): MyVersesState => {
    const id = myVersesId({ surah, from, to });
    const previous = state[id];
    if (previous && !previous.removed) return cleanName(name) ? renameInMyVerses(state, previous, name, now) : state;
    return { ...state, [id]: { surah, from, to, ...nameField(name), addedAt: now, changedAt: stamp(previous, now) } };
};

/** An empty name takes the name off */
export const renameInMyVerses = (state: MyVersesState, range: VerseRange, name: string, now: number): MyVersesState => {
    const id = myVersesId(range);
    const previous = state[id];
    if (!previous || previous.removed || cleanName(name) === (previous.name ?? '')) return state;
    const { surah, from, to, addedAt } = previous;
    return { ...state, [id]: { surah, from, to, ...nameField(name), addedAt, changedAt: stamp(previous, now) } };
};

export const removeFromMyVerses = (state: MyVersesState, range: VerseRange, now: number): MyVersesState => {
    const id = myVersesId(range);
    const previous = state[id];
    if (!previous || previous.removed) return state;
    return { ...state, [id]: { ...previous, changedAt: stamp(previous, now), removed: true } };
};
