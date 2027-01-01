import { Dispatch, SetStateAction, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useNavigationHelpers } from '@/contexts/NavigationContext';

/**
 * The navigator shows one screen at a time, so a screen left for another one (a search left for a verse)
 * is unmounted. Its state is kept here per history entry: going back to that entry brings it back,
 * opening the screen anew (a new entry) starts empty. Entries dropped from the history are collected.
 */
const store = new WeakMap<object, Map<string, unknown>>();

const entryStore = (entry: object) => {
    let values = store.get(entry);
    if (!values) {
        values = new Map();
        store.set(entry, values);
    }
    return values;
};

/** The history entry the screen was opened in; fixed for the screen's lifetime. */
const useEntry = () => {
    const { currentEntry } = useNavigationHelpers();
    return useRef(currentEntry).current;
};

/** Whether this screen is coming back to its history entry with saved state (e.g. to skip re-running a search). */
export const useIsRestoredScreen = (): boolean => {
    const entry = useEntry();
    return useRef(store.get(entry)?.size ? true : false).current;
};

/** Like useState, but the value survives leaving the screen and coming back to it with "back". */
export function useScreenState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
    const values = entryStore(useEntry());
    const [value, setValue] = useState<T>(() => {
        if (values.has(key)) return values.get(key) as T;
        return typeof initial === 'function' ? (initial as () => T)() : initial;
    });
    useEffect(() => {
        values.set(key, value);
    }, [values, key, value]);
    return [value, setValue];
}

/** Stands in for the history entry where a place outlives it */
const WHOLE_RUN = {};
/** Content arriving later than this no longer moves the page */
const RESTORE_WITHIN_MS = 3000;
/** Shown by then even if the content isn't as tall as it was */
const HIDDEN_AT_MOST_MS = 400;
/** Rows drawn past the remembered place */
const SPARE_ROWS = 4;

type Keep = 'visit' | 'app';
/**
 * 'visit': back to the same history entry. 'app': however the screen is opened again, until the app closes.
 * A name after it tells apart the lists one screen can show ('visit:mushaf').
 */
export type KeepPlace = Keep | `${Keep}:${string | number}`;

interface Place {
    y: number;
    /** How many rows a FlatList needs to reach it */
    rows: number;
}

/**
 * Behind `keepPlace` on the Scrollable components: a list comes back where it was left. It stays `hidden` until it is
 * there, so the page opens at its place instead of moving to it. Content may come after the first render (results,
 * texts read from storage), so it goes as far as it can each time the content grows.
 */
export const useKeptPlace = (keep: KeepPlace, rowCount = 0) => {
    const { currentEntry } = useNavigationHelpers();
    const entry = useEntry();
    const inApp = keep.startsWith('app');
    const key = useRef(inApp ? `scroll-${currentEntry.screen}-${keep}` : `scroll-${keep}`).current;
    const values = entryStore(inApp ? WHOLE_RUN : entry);
    const saved = useRef(values.get(key) as Place | undefined).current;

    const ref = useRef<any>(null);
    /** The place still to be reached, 0 once there */
    const target = useRef(saved?.y ?? 0);
    const openedAt = useRef(Date.now()).current;
    const heights = useRef({ view: 0, content: 0 });
    const [hidden, setHidden] = useState(target.current > 0);

    useEffect(() => {
        if (!hidden) return;
        const timer = setTimeout(() => setHidden(false), HIDDEN_AT_MOST_MS);
        return () => clearTimeout(timer);
    }, [hidden]);

    const isRestoring = () => {
        if (target.current > 0 && Date.now() - openedAt > RESTORE_WITHIN_MS) target.current = 0;
        return target.current > 0;
    };

    const restore = () => {
        const { view, content } = heights.current;
        if (view <= 0 || content <= view || !isRestoring()) return;
        const y = Math.min(target.current, content - view);
        // Layout values are fractional
        const reached = y >= target.current - 1;
        if (reached) target.current = 0;
        if (ref.current?.scrollToOffset) ref.current.scrollToOffset({ offset: y, animated: false });
        else ref.current?.scrollTo?.({ y, animated: false });
        if (reached) setHidden(false);
    };

    return {
        ref,
        hidden,
        rows: saved?.rows ?? 0,
        onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            if (isRestoring()) return;
            const { view, content } = heights.current;
            const y = Math.max(0, event.nativeEvent.contentOffset.y);
            const share = content > 0 ? Math.min(1, (y + view) / content) : 1;
            values.set(key, { y, rows: Math.ceil(share * rowCount) + SPARE_ROWS } satisfies Place);
        },
        onLayout: (event: LayoutChangeEvent) => {
            heights.current.view = event.nativeEvent.layout.height;
            restore();
        },
        onContentSizeChange: (_width: number, height: number) => {
            heights.current.content = height;
            restore();
        },
        onScrollBeginDrag: () => {
            target.current = 0;
            setHidden(false);
        },
    };
};
