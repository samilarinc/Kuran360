/**
 * Pure merge rules for syncing the personal hatims (personalHatim.ts) with the account, kept apart from storage and
 * Firestore so they can be tested on their own.
 */

/** A hatim read alone, page by page in the mushaf view, optionally by a deadline */
export interface PersonalHatim {
    id: string;
    title: string;
    /** The day it was started (YYYY-MM-DD) */
    startedAt: string;
    /** The last day to read on (YYYY-MM-DD), if there is one */
    deadline?: string;
    /** Pages read: the reading goes on from page `read + 1` */
    read: number;
    createdAt: number;
    /** When the title, start or deadline last changed (createdAt for hatims from before the sync) */
    editedAt?: number;
    /** When `read` last changed */
    readAt?: number;
    /** When `read` was last set lower by hand (a correction or a restart) */
    correctedAt?: number;
}

/** All personal hatims, and the ids deleted with when they were deleted, so a deleted hatim does not come back */
export interface PersonalHatimsState {
    hatims: PersonalHatim[];
    deleted: Record<string, number>;
}

const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined);

/** A hatim without its unset fields, so equal hatims compare equal as JSON and Firestore gets no undefined */
const compact = (hatim: PersonalHatim): PersonalHatim =>
    Object.fromEntries(Object.entries(hatim).filter(([, v]) => v !== undefined)) as unknown as PersonalHatim;

/** A hatim read from storage or the account, or null when it is broken */
export const normalizeHatim = (value: unknown): PersonalHatim | null => {
    if (!value || typeof value !== 'object') return null;
    const h = value as Partial<PersonalHatim>;
    if (typeof h.id !== 'string' || !h.id) return null;
    const read = typeof h.read === 'number' && Number.isFinite(h.read) ? Math.max(0, Math.round(h.read)) : 0;
    return compact({
        id: h.id,
        title: typeof h.title === 'string' ? h.title : '',
        startedAt: typeof h.startedAt === 'string' ? h.startedAt : '',
        deadline: typeof h.deadline === 'string' ? h.deadline : undefined,
        read,
        createdAt: time(h.createdAt) ?? 0,
        editedAt: time(h.editedAt),
        readAt: time(h.readAt),
        correctedAt: time(h.correctedAt),
    });
};

/** The state read from storage or the account, with broken entries left out */
export const normalizePersonalHatims = (value: Partial<{ hatims: unknown; deleted: unknown }> | null | undefined): PersonalHatimsState => {
    const hatims = Array.isArray(value?.hatims)
        ? value.hatims.map(normalizeHatim).filter((h): h is PersonalHatim => !!h)
        : [];
    const deleted: Record<string, number> = {};
    if (value?.deleted && typeof value.deleted === 'object') {
        for (const [id, at] of Object.entries(value.deleted as Record<string, unknown>)) {
            if (typeof at === 'number' && Number.isFinite(at)) deleted[id] = at;
        }
    }
    return { hatims, deleted };
};

const editedOf = (h: PersonalHatim) => h.editedAt ?? h.createdAt;

/**
 * One hatim both sides have, merged.
 * - Title, start and deadline: the side edited later (`editedAt`), the account's on a tie.
 * - Pages read: the larger, as reading only moves forward, so pages read on two devices are not lost. A lowering by
 *   hand (`correctedAt`) is kept against the other side's older reading: the other side's count only counts when it
 *   changed after the latest correction.
 */
export const mergeHatim = (local: PersonalHatim, remote: PersonalHatim): PersonalHatim => {
    const meta = editedOf(local) > editedOf(remote) ? local : remote;
    const corrected = Math.max(local.correctedAt ?? 0, remote.correctedAt ?? 0);
    const counts = (h: PersonalHatim) => (h.correctedAt ?? 0) === corrected || (h.readAt ?? 0) > corrected;
    const read = Math.max(...[local, remote].filter(counts).map(h => h.read));
    const readAt = Math.max(local.readAt ?? 0, remote.readAt ?? 0);
    return compact({
        ...meta,
        read,
        editedAt: time(Math.max(local.editedAt ?? 0, remote.editedAt ?? 0)),
        readAt: time(readAt),
        correctedAt: time(corrected),
    });
};

/** Newest first, then by id, so both sides list them the same */
const byNewest = (a: PersonalHatim, b: PersonalHatim) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The device's personal hatims merged with the account's copy.
 * - By id: a hatim only one side has is kept, one both have is merged (mergeHatim).
 * - Deletions: the union of both sides' deleted ids (the earlier time when both have one). A deleted id is gone for
 *   good, whatever either side did to it before or after, since ids are never reused.
 */
export const mergePersonalHatims = (local: PersonalHatimsState, remote: PersonalHatimsState): PersonalHatimsState => {
    const deleted: Record<string, number> = { ...local.deleted };
    for (const [id, at] of Object.entries(remote.deleted)) deleted[id] = id in deleted ? Math.min(deleted[id], at) : at;

    const remoteById = new Map(remote.hatims.map(h => [h.id, h]));
    const localIds = new Set(local.hatims.map(h => h.id));
    const hatims = [
        ...local.hatims.map(h => (remoteById.has(h.id) ? mergeHatim(h, remoteById.get(h.id)!) : compact(h))),
        ...remote.hatims.filter(h => !localIds.has(h.id)).map(compact),
    ].filter(h => !(h.id in deleted)).sort(byNewest);
    return { hatims, deleted };
};
