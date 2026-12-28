/**
 * The geometry of the tasbih, free of React. Beads are numbered from 1 in the order they are pulled; the position
 * on the strand is how many have been pulled, and is fractional while one is on its way across the gap.
 */

export const BEAD = 30;
/** Bare cord between the pulled beads and the waiting ones, center to center */
export const GAP = 92;
/** How far a bead moves when it cannot go over, as a share of the gap */
const GIVE = 0.08;
const SECTION = 33;
const ROUND = 99;

/** Finger travel that carries a bead over */
export const PULL_DISTANCE = GAP * 0.45;
const RETURN_DISTANCE = GAP * 0.25;
/** Movement under which a touch is still a tap */
export const TAP_SLOP = 8;
const FLICK_DISTANCE = 14;
const FLICK_SPEED = 0.35;
const TAP_MS = 220;
const TAP_DRIFT = 18;

export type Marker = 'separator' | 'head';
export type StrandItem = { order: number; kind: 'bead' | Marker };

/** Room a marker takes on the cord */
const MARKER_WIDTH: Record<Marker, number> = { separator: 12, head: 18 };

/** Counted steps in a row, strung on one cord */
export interface Strand {
    /** The step the cord starts with */
    firstStep: number;
    /** Beads per step; one infinite length for a counter with no target */
    lengths: number[];
    /** Beads of the steps before the current one */
    before: number;
}

type CountedStep = { count?: number; unlimited?: boolean };

/** The cord the given step is on. Neighbouring counted steps share it, as 33 + 33 + 33 do on a real tasbih. */
export const strandOf = (steps: CountedStep[], step: number): Strand => {
    if (steps[step]?.unlimited) return { firstStep: step, lengths: [Infinity], before: 0 };
    const counted = (index: number) => !!steps[index]?.count && !steps[index].unlimited;
    let first = step;
    while (counted(first - 1)) first--;
    let end = step + 1;
    while (counted(end)) end++;
    const lengths = steps.slice(first, end).map(s => s.count ?? 0);
    return { firstStep: first, lengths, before: lengths.slice(0, step - first).reduce((sum, n) => sum + n, 0) };
};

export const strandTotal = (lengths: number[]) => lengths.reduce((sum, n) => sum + n, 0);

/**
 * What follows bead `order` on the cord: a separator after every 33 and between steps, the head piece at the start,
 * after every 99 and at the end. A few beads left over after a round of 99 (the 100th) end without a second head piece.
 */
export const markerAfter = (lengths: number[], order: number): Marker | null => {
    if (order === 0) return 'head';
    const total = strandTotal(lengths);
    if (order > total) return null;
    let start = 0;
    let index = 0;
    while (order > start + lengths[index]) start += lengths[index++];
    const inStep = order - start;
    if (inStep !== lengths[index] && inStep % SECTION !== 0) return null;
    if (order % ROUND === 0) return 'head';
    if (order === total) return total < ROUND || total % ROUND >= SECTION ? 'head' : null;
    return 'separator';
};

const markerWidth = (lengths: number[], order: number) => {
    const marker = markerAfter(lengths, order);
    return marker ? MARKER_WIDTH[marker] : 0;
};

/** Cord length from bead `from` to a later bead `to`, center to center */
const span = (lengths: number[], from: number, to: number) => {
    let length = (to - from) * BEAD;
    for (let order = from; order < to; order++) length += markerWidth(lengths, order);
    return length;
};

/** Where an item rests along the cord once `pulled` beads are over: 0 is the middle of the gap, pulled ones are negative. */
export const restOffset = (lengths: number[], { order, kind }: StrandItem, pulled: number): number => {
    const fromBead = kind === 'bead' ? 0 : (BEAD + MARKER_WIDTH[kind]) / 2;
    // A marker comes over together with the bead before it
    if (order > pulled) return GAP / 2 + span(lengths, pulled + 1, order) + fromBead;
    return -GAP / 2 - markerWidth(lengths, pulled) - span(lengths, order, pulled) + fromBead;
};

/** The beads and markers within `reach` beads of the gap */
export const visibleItems = (lengths: number[], pulled: number, reach: number): StrandItem[] => {
    const items: StrandItem[] = [];
    const last = Math.min(strandTotal(lengths), pulled + reach);
    for (let order = Math.max(0, pulled - reach); order <= last; order++) {
        if (order > 0) items.push({ order, kind: 'bead' });
        const marker = markerAfter(lengths, order);
        if (marker) items.push({ order, kind: marker });
    }
    return items;
};

/** The cord hangs as a parabola from both edges */
export interface Cord {
    halfWidth: number;
    /** Cord length from the middle to an edge */
    halfLength: number;
    /** How many beads to draw on each side */
    reach: number;
    /** x from the middle, y down from the edges, and the slope there in degrees */
    at: (offset: number) => { x: number; y: number; angle: number };
}

const CORD_STEP = 2;

export const hangCord = (width: number, sag: number): Cord => {
    const halfWidth = width / 2;
    const slopeAt = (x: number) => (-2 * sag * x) / (halfWidth * halfWidth);
    // x at every CORD_STEP along the cord
    const xs = [0];
    while (xs[xs.length - 1] < halfWidth) {
        const x = xs[xs.length - 1];
        xs.push(x + CORD_STEP / Math.hypot(1, slopeAt(x)));
    }
    const halfLength = (xs.length - 1) * CORD_STEP;
    return {
        halfWidth,
        halfLength,
        // Two spare beads per side, so none is missing while the animation is behind the count
        reach: Math.max(1, Math.ceil((halfLength - GAP / 2) / BEAD)) + 2,
        at: offset => {
            const along = Math.min(Math.abs(offset), halfLength) / CORD_STEP;
            const index = Math.min(Math.floor(along), xs.length - 2);
            const x = Math.sign(offset) * (xs[index] + (xs[index + 1] - xs[index]) * (along - index));
            return { x, y: sag * (1 - (x / halfWidth) ** 2), angle: (Math.atan(slopeAt(x)) * 180) / Math.PI };
        },
    };
};

/** Length over which beads fade towards the ends of the cord */
export const FADE = 40;

export interface ItemPath {
    /** Strand positions, rising; the other lists hold the item's place at each */
    positions: number[];
    x: number[];
    y: number[];
    angle: number[];
    opacity: number[];
}

/** An item's way along the cord as a function of the strand position, for one Animated interpolation. */
export const itemPath = (cord: Cord, lengths: number[], item: StrandItem): ItemPath => {
    const path: ItemPath = { positions: [], x: [], y: [], angle: [], opacity: [] };
    const add = (position: number, offset: number) => {
        const { x, y, angle } = cord.at(offset);
        path.positions.push(position);
        path.x.push(x);
        path.y.push(y);
        path.angle.push(angle);
        path.opacity.push(Math.max(0, Math.min(1, (cord.halfLength - Math.abs(offset)) / FADE)));
    };
    const last = Math.min(strandTotal(lengths), item.order + cord.reach);
    for (let pulled = Math.max(0, item.order - cord.reach); pulled <= last; pulled++) {
        const offset = restOffset(lengths, item, pulled);
        add(pulled, offset);
        if (pulled === item.order - 1) {
            // The way across the gap is long enough for the curve to show
            const landing = restOffset(lengths, item, item.order);
            [0.25, 0.5, 0.75].forEach(part => add(pulled + part, offset + (landing - offset) * part));
        }
    }
    return path;
};

/**
 * Share of the gap a bead has crossed for a finger moved `dx`: beads are pulled to the left, and negative is the last
 * one going back. A way that is closed only gives a little.
 */
export const pullProgress = (dx: number, forward: boolean, back: boolean) =>
    Math.max(back ? -1 : -GIVE, Math.min(forward ? 1 : GIVE, -dx / GAP));

export const isPullStart = (dx: number, dy: number) => Math.abs(dx) > TAP_SLOP && Math.abs(dx) > Math.abs(dy) * 1.2;

/** Beads a held one has moved the count by: 1 over, -1 taken back */
export type Shift = -1 | 0 | 1;

/**
 * The shift once the finger is `dx` from where it took hold. Turning around in the same touch puts the bead back; that
 * happens nearer to its start than the pull did, so a finger resting at the threshold does not count back and forth.
 */
export const pullShift = (shift: Shift, dx: number, forward: boolean, back: boolean): Shift => {
    if (forward && -dx >= PULL_DISTANCE) return 1;
    if (back && dx >= PULL_DISTANCE) return -1;
    return Math.abs(dx) <= RETURN_DISTANCE || Math.sign(-dx) !== shift ? 0 : shift;
};

/**
 * Whether a drag let go before the threshold still counts: a flick, or a tap whose finger slid a little.
 * `dx` includes the slop, `vx` is in px/ms.
 */
export const countsOnRelease = (dx: number, vx: number, ms: number) =>
    (-dx >= FLICK_DISTANCE && -vx >= FLICK_SPEED) || (ms <= TAP_MS && Math.abs(dx) <= TAP_DRIFT);

/** A flick to the right takes one back; further than a tap can drift, so a sloppy tap never does. */
export const undoesOnRelease = (dx: number, vx: number) => dx > TAP_DRIFT && vx >= FLICK_SPEED;
