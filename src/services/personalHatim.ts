import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { dateKey, planProgress, PlanProgress } from './threeMonths';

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
}

const KEY = 'personalHatims.v1';

let hatims: PersonalHatim[] = [];
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach(listener => listener());

const persist = (next: PersonalHatim[]) => {
    hatims = next;
    emit();
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => { });
};

const load = (): Promise<void> => {
    loadPromise ||= (async () => {
        try {
            const stored = await AsyncStorage.getItem(KEY);
            if (stored) {
                hatims = JSON.parse(stored) as PersonalHatim[];
                emit();
            }
        } catch {
            // Nothing stored or unreadable: start empty
        }
    })();
    return loadPromise;
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    load();
    return () => listeners.delete(listener);
};

/** The user's personal hatims, newest first; re-renders when any of them changes */
export const usePersonalHatims = (): PersonalHatim[] =>
    useSyncExternalStore(subscribe, () => hatims, () => hatims);

export const getPersonalHatims = async (): Promise<PersonalHatim[]> => {
    await load();
    return hatims;
};

export const createPersonalHatim = async (title: string, deadline?: Date, now = new Date()): Promise<PersonalHatim> => {
    await load();
    const hatim: PersonalHatim = {
        id: `p${now.getTime().toString(36)}`,
        title: title.trim(),
        startedAt: dateKey(now),
        deadline: deadline ? dateKey(deadline) : undefined,
        read: 0,
        createdAt: now.getTime(),
    };
    persist([hatim, ...hatims]);
    return hatim;
};

export const deletePersonalHatim = async (id: string) => {
    await load();
    persist(hatims.filter(h => h.id !== id));
};

/** Sets how many pages are read (clamped to the mushaf) */
export const setPersonalHatimRead = async (id: string, read: number) => {
    await load();
    const clamped = Math.min(Math.max(Math.round(read), 0), TOTAL_MUSHAF_PAGES);
    if (!hatims.some(h => h.id === id && h.read !== clamped)) return;
    persist(hatims.map(h => (h.id === id ? { ...h, read: clamped } : h)));
};

/**
 * A page of the mushaf view was read while reading for this hatim. Only the next unread page counts, so leafing
 * back or jumping ahead doesn't move the hatim.
 */
export const markPersonalHatimPage = async (id: string, page: number) => {
    await load();
    const hatim = hatims.find(h => h.id === id);
    if (hatim && page === hatim.read + 1) await setPersonalHatimRead(id, page);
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

/** The page to open when reading on */
export const personalHatimNextPage = (hatim: PersonalHatim) => Math.min(hatim.read + 1, TOTAL_MUSHAF_PAGES);
