import { useMemo, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { withoutReadyPassages } from '@/data/myVersesPresets';
import { readStored } from '@/utils/readStored';
import { stableJson } from './fastingKazaMerge';
import {
    addToMyVerses, listMyVerses, mergeMyVerses, MyVersesEntry, MyVersesState, normalizeMyVerses, removeFromMyVerses, renameInMyVerses,
    VerseRange,
} from './myVersesMerge';

const KEY = 'myVerses.v1';

let state: MyVersesState = {};
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

let writeHandler: (() => void) | null = null;

/** Tells the account sync (myVersesSync.ts) that the device's list changed, without this module importing Firestore */
export const onMyVersesWrite = (next: (() => void) | null) => {
    writeHandler = next;
};

const persist = (next: MyVersesState) => {
    state = next;
    listeners.forEach(listener => listener());
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(error => console.error('Error saving my verses:', error));
};

/** Rejects when the stored list cannot be read, so no change is saved over it; the next call reads again */
const load = (): Promise<void> => {
    loadPromise ||= (async () => {
        const stored = await readStored(KEY);
        if (!stored) return;
        state = normalizeMyVerses(stored);
        listeners.forEach(listener => listener());
    })().catch(error => {
        loadPromise = null;
        throw error;
    });
    return loadPromise;
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    load().catch(error => console.error('Error reading my verses:', error));
    return () => { listeners.delete(listener); };
};

const useMyVersesState = () => useSyncExternalStore(subscribe, () => state, () => state);

/** The user's own passages in the order they were added; re-renders when it changes */
export const useMyVerses = (): MyVersesEntry[] => {
    const current = useMyVersesState();
    return useMemo(() => withoutReadyPassages(listMyVerses(current)), [current]);
};

/** The list with its removal marks, as the account sync sends it */
export const getMyVersesState = async (): Promise<MyVersesState> => {
    await load();
    return state;
};

/** Merges the account's copy into the device's; the sync sends the merged copy itself */
export const mergeRemoteMyVerses = async (remote: MyVersesState) => {
    await load();
    const merged = mergeMyVerses(state, remote);
    if (stableJson(merged) !== stableJson(state)) persist(merged);
};

const change = async (update: (current: MyVersesState) => MyVersesState) => {
    await load();
    const next = update(state);
    if (next === state) return;
    persist(next);
    writeHandler?.();
};

export const addMyVerses = (range: VerseRange, name?: string) =>
    change(current => addToMyVerses(current, range, Date.now(), name));

export const renameMyVerses = (range: VerseRange, name: string) =>
    change(current => renameInMyVerses(current, range, name, Date.now()));

export const removeMyVerses = (range: VerseRange) =>
    change(current => removeFromMyVerses(current, range, Date.now()));
