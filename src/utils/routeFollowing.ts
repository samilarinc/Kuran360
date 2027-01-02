import type { MapPoint, MapUser } from '@/components/LeafletMap/types';
import { Route, RouteProgress, routeProgress } from '@/utils/routing';

/** Following somebody along a route with positions that jump about between tall buildings */

export interface Fix extends MapUser {
    accuracy: number;
    /** When it was measured (ms) */
    time: number;
}

/** A better position stands this long against a much worse one */
const KEEP_MS = 12_000;

/** Whether a new position should replace the last one: a rough one right after a good one is a reflection off the towers */
export const isBetterFix = (last: Fix | null, next: Fix): boolean =>
    !last || next.accuracy <= 30 || next.accuracy <= last.accuracy * 1.5 || next.time - last.time > KEEP_MS;

const OFF_METRES = { foot: 40, car: 60 };
/** Off the route for this long before a new one is looked for */
const OFF_MS = 6_000;
const ARRIVED_METRES = { foot: 20, car: 40 };
/** A position rougher than this neither ends the guidance nor takes it up again */
const SURE_METRES = 35;
/** Farther from the last street than this, the end of the route is not the place itself */
const DOOR_METRES = 60;

export interface Following {
    progress: RouteProgress;
    /** Since when the user is off the route */
    offSince: number | null;
    /** Time for a new route from here */
    lost: boolean;
    arrived: boolean;
}

export const followRoute = (route: Route, goal: MapPoint, fix: Fix, before: Following | null, distance: (a: MapPoint, b: MapPoint) => number): Following => {
    const progress = routeProgress(route, fix);
    const near = ARRIVED_METRES[route.mode];
    const toGoal = distance(fix, goal), toEnd = route.endGap <= DOOR_METRES ? distance(fix, route.points[route.points.length - 1]) : Infinity;
    // Just behind the building the way round it may still be long
    const there = toGoal <= near / 2 || (Math.min(toGoal, toEnd) <= near && progress.metresLeft <= near * 3);
    // Walking on past the place takes the guidance up again
    const arrived = fix.accuracy > SURE_METRES ? !!before?.arrived : there || (!!before?.arrived && Math.min(toGoal, toEnd) <= near * 2.5);
    // Still on the way from where the user stood to the nearest street
    const setOut = progress.metresLeft > route.metres - 10 ? route.startGap + 20 : 0;
    const lastSteps = progress.metresLeft < 10 && toGoal <= route.endGap + 20 ? route.endGap + 20 : 0;
    // With a position that may be 60 m off, 50 m beside the street says nothing
    const off = !arrived && progress.off > Math.max(OFF_METRES[route.mode], fix.accuracy, setOut, lastSteps);
    const offSince = off ? before?.offSince ?? fix.time : null;
    return { progress, offSince, lost: offSince !== null && fix.time - offSince >= OFF_MS, arrived };
};
