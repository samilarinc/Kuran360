import type { MapCommand, MapFit, MapPoint } from './types';

type View = { point: MapPoint; zoom?: number };

/**
 * Where the map looks, for a page that loads late or again: what was asked for while no page was there to hear it, or
 * else where the page before it stood.
 */
export const createLookingAt = () => {
    let missed: 'center' | 'fit' | null = null;
    let stood: View | null = null;
    return {
        /** The screen wants another view; `heard` when a page was there to take it */
        asked: (what: 'center' | 'fit', heard: boolean) => { missed = heard ? null : what; },
        /** The page reports where it stands */
        moved: (view: View) => { stood = view; },
        /** What to tell a page that has just loaded; null when it opened at the right place */
        onLoad: (wanted: View, fit?: MapFit): MapCommand | null => {
            const what = missed;
            missed = null;
            if (fit && (what === 'fit' || (!what && !stood))) return { type: 'fit', fit };
            if (what) return { type: 'center', ...wanted };
            return stood && { type: 'center', ...stood };
        },
    };
};
