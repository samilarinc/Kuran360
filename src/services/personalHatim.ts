import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { dateKey, dayDiff, planProgress, PlanProgress } from './threeMonths';
import {
    mergePersonalHatims, normalizePersonalHatims, PersonalHatim, PersonalHatimsState,
} from './personalHatimMerge';
import { stableJson } from './fastingKazaMerge';
import { readStored } from '@/utils/readStored';

export type { PersonalHatim } from './personalHatimMerge';

const KEY = 'personalHatims.v1';
/** Deleted ids with when they were deleted, for the account sync (personalHatimSync.ts) */
const DELETED_KEY = 'personalHatims.deleted.v1';

let hatims: PersonalHatim[] = [];
let deleted: Record<string, number> = {};
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach(listener => listener());

/** `urgent` false: a page read while reading, which the account sync may send a little later with the next ones */
type WriteHandler = (urgent: boolean) => void;
let writeHandler: WriteHandler | null = null;

/** Tells the account sync that the device's hatims changed, without this module importing Firestore */
export const onPersonalHatimsWrite = (next: WriteHandler | null) => {
    writeHandler = next;
};

const persist = (next: PersonalHatim[], nextDeleted = deleted, urgent: boolean | null = true) => {
    hatims = next;
    const deletedChanged = nextDeleted !== deleted;
    deleted = nextDeleted;
    emit();
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => { });
    if (deletedChanged) AsyncStorage.setItem(DELETED_KEY, JSON.stringify(nextDeleted)).catch(() => { });
    if (urgent !== null) writeHandler?.(urgent);
};

/** Rejects when the stored hatims cannot be read, so no change is saved over them; the next call reads again */
const load = (): Promise<void> => {
    loadPromise ||= (async () => {
        const [stored, storedDeleted] = await Promise.all([readStored(KEY), readStored(DELETED_KEY)]);
        const state = normalizePersonalHatims({ hatims: stored ?? [], deleted: storedDeleted ?? {} });
        if (state.hatims.length || Object.keys(state.deleted).length) {
            hatims = state.hatims;
            deleted = state.deleted;
            emit();
        }
    })().catch(error => {
        loadPromise = null;
        throw error;
    });
    return loadPromise;
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    load().catch(error => console.error('Error reading personal hatims:', error));
    return () => listeners.delete(listener);
};

/** The user's personal hatims, newest first; re-renders when any of them changes */
export const usePersonalHatims = (): PersonalHatim[] =>
    useSyncExternalStore(subscribe, () => hatims, () => hatims);

export const getPersonalHatims = async (): Promise<PersonalHatim[]> => {
    await load();
    return hatims;
};

/** The hatims and the deleted ids, as the account sync sends them */
export const getPersonalHatimsState = async (): Promise<PersonalHatimsState> => {
    await load();
    return { hatims, deleted };
};

/** Merges the account's copy into the device's (see mergePersonalHatims); open screens show the result */
export const mergeRemotePersonalHatims = async (remote: PersonalHatimsState) => {
    await load();
    const merged = mergePersonalHatims({ hatims, deleted }, remote);
    if (stableJson(merged) === stableJson({ hatims, deleted })) return;
    // The sync sends the merged copy itself once merged
    persist(merged.hatims, merged.deleted, null);
};

export const createPersonalHatim = async (title: string, deadline?: Date, now = new Date()): Promise<PersonalHatim> => {
    await load();
    const hatim: PersonalHatim = {
        // The random part keeps hatims started on two devices in the same millisecond apart
        id: `p${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim(),
        startedAt: dateKey(now),
        deadline: deadline ? dateKey(deadline) : undefined,
        read: 0,
        createdAt: now.getTime(),
        editedAt: now.getTime(),
    };
    persist([hatim, ...hatims]);
    return hatim;
};

export const deletePersonalHatim = async (id: string) => {
    await load();
    if (id in deleted) return;
    // Recorded even for a hatim not here yet, so it doesn't arrive from the account later
    persist(hatims.filter(h => h.id !== id), { ...deleted, [id]: Date.now() });
};

const setRead = (id: string, read: number, urgent: boolean) => {
    const clamped = Math.min(Math.max(Math.round(read), 0), TOTAL_MUSHAF_PAGES);
    if (!hatims.some(h => h.id === id && h.read !== clamped)) return;
    const now = Date.now();
    persist(hatims.map(h => (h.id === id
        ? { ...h, read: clamped, readAt: now, ...(clamped < h.read ? { correctedAt: now } : {}) }
        : h)), deleted, urgent);
};

/** Sets how many pages are read (clamped to the mushaf) */
export const setPersonalHatimRead = async (id: string, read: number) => {
    await load();
    setRead(id, read, true);
};

/**
 * A page of the mushaf view was read while reading for this hatim. Only the next unread page counts, so leafing
 * back or jumping ahead doesn't move the hatim.
 */
export const markPersonalHatimPage = async (id: string, page: number) => {
    await load();
    const hatim = hatims.find(h => h.id === id);
    if (hatim && page === hatim.read + 1) setRead(id, page, false);
};

const parseKey = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const personalHatimDeadline = (hatim: PersonalHatim): Date | undefined =>
    hatim.deadline ? parseKey(hatim.deadline) : undefined;

/** Where the hatim stands against its deadline; undefined without one */
export const personalHatimProgress = (hatim: PersonalHatim, now = new Date()): PlanProgress | undefined => {
    const deadline = personalHatimDeadline(hatim);
    return deadline ? planProgress({ startedAt: hatim.startedAt }, hatim.read, deadline, now) : undefined;
};

/**
 * When the hatim ends if reading goes on at the pace so far (pages read over the days since it started, today
 * included); null before the first page, once done, or when it started today and the pace says nothing yet.
 */
export const personalHatimForecast = (hatim: PersonalHatim, now = new Date()): Date | null => {
    if (hatim.read <= 0 || hatim.read >= TOTAL_MUSHAF_PAGES || !hatim.startedAt) return null;
    const days = dayDiff(parseKey(hatim.startedAt), now) + 1;
    if (days < 2) return null;
    const perDay = hatim.read / days;
    const finish = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    finish.setDate(finish.getDate() + Math.ceil((TOTAL_MUSHAF_PAGES - hatim.read) / perDay));
    return finish;
};

/** The page to open when reading on */
export const personalHatimNextPage = (hatim: PersonalHatim) => Math.min(hatim.read + 1, TOTAL_MUSHAF_PAGES);
