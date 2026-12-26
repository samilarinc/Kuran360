import { useEffect, useReducer } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import type { TajweedSpan } from '@/utils/tajweed';

/**
 * Colored tajweed spans (public/tajweed.json, built by scripts/build_tajweed.py), loaded only once the setting is
 * turned on. The web fetches it from the site; the apps download it from kuran360.com into the documents folder
 * once and read it from there afterwards. Any failure just leaves the text uncolored.
 */

type TajweedMap = Record<string, TajweedSpan[]>;

const isWeb = Platform.OS === 'web';
const DATA_URL = isWeb ? '/tajweed.json' : 'https://kuran360.com/tajweed.json';
// Bump the version when public/tajweed.json changes, so the apps download it again
const LOCAL_PATH = `${FileSystem.documentDirectory}tajweed-v1.json`;
// After a failed load (offline), wait this long before the next verse on screen tries again
const RETRY_DELAY_MS = 30_000;

let spans: TajweedMap | null = null;
let loading: Promise<void> | null = null;
let failedAt = 0;
const listeners = new Set<() => void>();

const fetchMap = async (): Promise<TajweedMap> => {
    if (isWeb) {
        const response = await fetch(DATA_URL);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }
    if (!(await FileSystem.getInfoAsync(LOCAL_PATH)).exists) {
        const partial = `${LOCAL_PATH}.part`;
        const result = await FileSystem.downloadAsync(DATA_URL, partial);
        if (result.status !== 200) {
            await FileSystem.deleteAsync(partial, { idempotent: true });
            throw new Error(`HTTP ${result.status}`);
        }
        await FileSystem.moveAsync({ from: partial, to: LOCAL_PATH });
    }
    try {
        return JSON.parse(await FileSystem.readAsStringAsync(LOCAL_PATH));
    } catch (error) {
        // A broken file would fail forever; remove it so the next try downloads it again
        await FileSystem.deleteAsync(LOCAL_PATH, { idempotent: true });
        throw error;
    }
};

const loadTajweed = (): void => {
    if (spans || loading !== null || Date.now() - failedAt < RETRY_DELAY_MS) return;
    loading = fetchMap()
        .then(map => {
            spans = map;
            listeners.forEach(listener => listener());
        })
        .catch(error => {
            failedAt = Date.now();
            console.warn('Tajweed data could not be loaded', error);
        })
        .finally(() => {
            loading = null;
        });
};

/**
 * The verse's tajweed spans, or null while they load, when coloring is off or when there are none.
 * The first call with `enabled` starts the load; every verse on screen re-renders once it is done.
 */
export const useTajweedSpans = (surahNumber: number, verseNumber: number, enabled: boolean): TajweedSpan[] | null => {
    const [, rerender] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
        if (!enabled || spans) return;
        listeners.add(rerender);
        loadTajweed();
        return () => {
            listeners.delete(rerender);
        };
    }, [enabled]);
    if (!enabled || !spans) return null;
    return spans[`${surahNumber}:${verseNumber}`] ?? null;
};
