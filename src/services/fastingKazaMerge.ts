/**
 * Pure merge rules for syncing the fasting log (threeMonths.ts) and the kaza tracker (kazaTracker.ts) with the
 * account, kept apart from storage and Firestore so they can be tested on their own.
 */
import { compareText } from '@/utils/compareText';
import type { FastMark, ReadingPlan, ThreeMonthsState } from '@/services/threeMonths';
import type { KazaCounts, KazaKey } from '@/services/kazaTracker';

export const KAZA_KEYS: KazaKey[] = ['sabah', 'ogle', 'ikindi', 'aksam', 'yatsi', 'vitir', 'oruc'];

export const emptyKazaCounts = (): KazaCounts => ({ sabah: 0, ogle: 0, ikindi: 0, aksam: 0, yatsi: 0, vitir: 0, oruc: 0 });

/**
 * The kaza tracker as two counters that only grow: everything ever added as owed and everything ever made up
 * (or taken off). The count shown is their difference, and two copies merge by taking the larger of each counter,
 * so a make-up done on one device is not undone by an older copy on another.
 */
export interface KazaTally {
    owed: KazaCounts;
    madeUp: KazaCounts;
}

export const emptyKazaTally = (): KazaTally => ({ owed: emptyKazaCounts(), madeUp: emptyKazaCounts() });

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** A tally read from storage or the account, with missing or broken numbers as 0 */
export const normalizeKazaTally = (tally: Partial<{ owed: Partial<KazaCounts>; madeUp: Partial<KazaCounts> }> | null | undefined): KazaTally => {
    const next = emptyKazaTally();
    for (const key of KAZA_KEYS) {
        next.owed[key] = count(tally?.owed?.[key]);
        next.madeUp[key] = count(tally?.madeUp?.[key]);
    }
    return next;
};

/** The counts shown: owed minus made up, never below 0 */
export const kazaCountsOf = (tally: KazaTally): KazaCounts => {
    const counts = emptyKazaCounts();
    for (const key of KAZA_KEYS) counts[key] = Math.max(0, tally.owed[key] - tally.madeUp[key]);
    return counts;
};

/** A tally for counts kept before the tally existed: all of it owed */
export const tallyFromCounts = (counts: Partial<KazaCounts> | undefined): KazaTally =>
    normalizeKazaTally({ owed: counts, madeUp: emptyKazaCounts() });

/** The tally changed so it shows `counts`: a rise is added to owed, a fall to made up */
export const withKazaCounts = (tally: KazaTally, counts: KazaCounts): KazaTally => {
    const current = kazaCountsOf(tally);
    const next: KazaTally = { owed: { ...tally.owed }, madeUp: { ...tally.madeUp } };
    for (const key of KAZA_KEYS) {
        const target = count(counts[key]);
        if (target > current[key]) next.owed[key] += target - current[key];
        else if (target < current[key]) next.madeUp[key] += current[key] - target;
    }
    return next;
};

/** Both copies merged: the larger of each counter */
export const mergeKazaTally = (local: KazaTally, remote: KazaTally): KazaTally => {
    const next = emptyKazaTally();
    for (const key of KAZA_KEYS) {
        next.owed[key] = Math.max(local.owed[key], remote.owed[key]);
        next.madeUp[key] = Math.max(local.madeUp[key], remote.madeUp[key]);
    }
    return next;
};

export interface FastMarkChange {
    before: FastMark | undefined;
    after: FastMark | undefined;
}

/**
 * The fasting log merged with the account's copy, and the marks that changed on the device's side (for the kaza
 * tracker's owed fasts, see syncKazaFast).
 * - Fasts, by day: a day only one side knows (a mark or a recorded change) is kept. When both know it, the later
 *   change wins (`edited` times, a clear included, so a removed mark is not brought back); without times, or on a tie,
 *   the account's copy wins.
 * - Plans, by Hijri year: union; a year on both sides takes the side whose plans or settings changed later
 *   (`prefsAt`), the account's on a tie.
 * - askFasts: the side that changed later, the account's on a tie; the other side's when one has none.
 * - Answered days: union.
 */
export const mergeFastLog = (local: ThreeMonthsState, remote: ThreeMonthsState): { state: ThreeMonthsState; changes: FastMarkChange[] } => {
    const localEdited = local.edited ?? {};
    const remoteEdited = remote.edited ?? {};
    const days = new Set([
        ...Object.keys(local.fasts), ...Object.keys(localEdited), ...Object.keys(remote.fasts), ...Object.keys(remoteEdited),
    ]);
    const fasts: Record<string, FastMark> = {};
    const edited: Record<string, number> = {};
    const changes: FastMarkChange[] = [];
    for (const day of [...days].sort(compareText)) {
        const localKnows = day in local.fasts || day in localEdited;
        const remoteKnows = day in remote.fasts || day in remoteEdited;
        const takeLocal = !remoteKnows || (localKnows && (localEdited[day] ?? 0) > (remoteEdited[day] ?? 0));
        const mark = takeLocal ? local.fasts[day] : remote.fasts[day];
        if (mark) fasts[day] = mark;
        const time = Math.max(localEdited[day] ?? 0, remoteEdited[day] ?? 0);
        if (day in localEdited || day in remoteEdited) edited[day] = time;
        if (mark !== local.fasts[day]) changes.push({ before: local.fasts[day], after: mark });
    }

    const localNewer = (local.prefsAt ?? 0) > (remote.prefsAt ?? 0);
    const plans: Record<string, ReadingPlan> = localNewer
        ? { ...remote.plans, ...local.plans }
        : { ...local.plans, ...remote.plans };
    const askFasts = remote.askFasts === undefined || (localNewer && local.askFasts !== undefined) ? local.askFasts : remote.askFasts;
    const answered = [...new Set([...(local.answered ?? []), ...(remote.answered ?? [])])].sort(compareText);
    const prefsAt = Math.max(local.prefsAt ?? 0, remote.prefsAt ?? 0);

    const state: ThreeMonthsState = { fasts, plans };
    if (Object.keys(edited).length) state.edited = edited;
    if (askFasts !== undefined) state.askFasts = askFasts;
    if (answered.length) state.answered = answered;
    if (prefsAt) state.prefsAt = prefsAt;
    return { state, changes };
};

/** JSON with object keys sorted, for comparing copies whose keys came back in another order */
export const stableJson = (value: unknown): string => JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort(compareText).map(k => [k, (v as Record<string, unknown>)[k]]))
        : v);
