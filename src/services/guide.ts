import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { View } from 'react-native';

/**
 * The guided tours: each points out a screen's main controls once, the first time the screen opens. The screens only
 * name their controls (`guideTarget`); components/GuideTour finds them on screen and draws over them.
 */
export const GUIDES = {
    menu: ['surahs', 'shortcuts', 'verse-finder', 'header-controls'],
    reading: ['verse-play', 'verse-word', 'verse-tafsir', 'verse-more'],
} as const;

export type GuideId = keyof typeof GUIDES;
export type GuideTargetId = (typeof GUIDES)[GuideId][number];

const DONE_KEY = 'guide.v1';

let done: GuideId[] = [];
const targets = new Map<GuideTargetId, View>();
/** Scrolls the open screen by this much, for controls further down the page */
let scrollBy: ((distance: number) => void) | null = null;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const save = (next: GuideId[]) => {
    done = next;
    emit();
    AsyncStorage.setItem(DONE_KEY, JSON.stringify(done)).catch(error => console.warn('Could not save the seen tours:', error));
};

export const loadGuides = async (): Promise<void> => {
    try {
        const stored = await AsyncStorage.getItem(DONE_KEY);
        if (stored) done = JSON.parse(stored);
    } catch (error) {
        // Better no tour than one that comes back at every start
        done = Object.keys(GUIDES) as GuideId[];
        console.warn('Could not read the seen tours:', error);
    }
};

export const finishGuide = (id: GuideId) => { if (!done.includes(id)) save([...done, id]); };

/** Shows every tour again */
export const restartGuides = () => save([]);

export const useGuideDone = (id: GuideId): boolean => useSyncExternalStore(subscribe, () => done.includes(id), () => true);

/** Whether the tour's first control is on screen, so the screen has finished loading */
export const useGuideReady = (id: GuideId): boolean =>
    useSyncExternalStore(subscribe, () => targets.has(GUIDES[id][0]), () => false);

const refs = new Map<GuideTargetId, (view: View | null) => void>();

/** The ref of a control a tour points out; the same function every time, so a re-render doesn't detach it */
export const guideTarget = (id: GuideTargetId) => {
    let ref = refs.get(id);
    if (!ref) {
        ref = view => {
            if (view) targets.set(id, view);
            else targets.delete(id);
            // The first controls only: they start a tour
            if (id === 'surahs' || id === 'verse-play') emit();
        };
        refs.set(id, ref);
    }
    return ref;
};

export const getGuideTarget = (id: GuideTargetId) => targets.get(id);

export const setGuideScroller = (scroller: ((distance: number) => void) | null) => { scrollBy = scroller; };
export const scrollGuide = (distance: number) => scrollBy?.(distance);
