/* eslint-disable no-bitwise -- flags and packed numbers of a binary file */
import type { MapPoint } from '@/components/LeafletMap/types';

/**
 * Directions without internet, on the .graph file of a map pack (scripts/build_map_pack.py writes it; the constants
 * below are shared with it). Plain typed arrays, no native module, no work at load time beyond wrapping the file.
 */

export type TravelMode = 'foot' | 'car';

const WAY_KINDS = [
    'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track',
    'pedestrian', 'footway', 'path', 'steps', 'cycleway',
] as const;
export type WayKind = typeof WAY_KINDS[number];
const SECONDARY = WAY_KINDS.indexOf('secondary');
const TERTIARY = WAY_KINDS.indexOf('tertiary');
const STEPS = WAY_KINDS.indexOf('steps');
const FIRST_WALKWAY = WAY_KINDS.indexOf('pedestrian');

const FOOT_FORWARD = 1, FOOT_BACK = 2, CAR_FORWARD = 4, CAR_BACK = 8, TUNNEL = 16, INDOOR = 64, LINK = 128,
    ROUNDABOUT = 256, CROSSING = 512, ESCALATOR = 1024, ISLAND = 4096, MOSQUE = 8192, CLIMBS = 16384, FALLS = 32768;
const SIGNAL = 1, CAR_BLOCKED = 2, FOOT_BLOCKED = 4;

const MAGIC = 0x3036334b; // 'K360'
const FORMAT = 1;
const HEADER_BYTES = 32;
const SHAPE_UNIT = 5e-6;
const LAT_METRES = 111195;
const RAD = Math.PI / 180;

export const WALK_KMH = 4.8;
const MAX_CAR_MS = 120 / 3.6;
/** Nobody stands in a tunnel looking for the way, so a street above it wins unless it is this much farther away */
const TUNNEL_SNAP_METRES = 80;
const SNAP_LIMIT_METRES = 3000;

export interface WayName {
    ar: string;
    /** Latin letters, mostly English */
    en: string;
    /** Only when it differs from `en` */
    tr: string;
}

export interface RoutingGraph {
    nodes: number;
    edges: number;
    lat: Int32Array;
    lng: Int32Array;
    from: Uint32Array;
    to: Uint32Array;
    shapeAt: Uint32Array;
    height: Int16Array;
    decimetres: Uint16Array;
    flags: Uint16Array;
    name: Uint16Array;
    kind: Uint8Array;
    kmh: Uint8Array;
    nodeFlags: Uint8Array;
    shapes: Uint8Array;
    names: WayName[];
    /** first banned directed edge -> the ones that may not follow it */
    bans: Map<number, number[]>;
    /** Directed edges (edge * 2, + 1 when used backwards) leaving node n: leaving[firstLeaving[n] .. firstLeaving[n + 1]] */
    firstLeaving: Uint32Array;
    leaving: Uint32Array;
    /** Headings at the start and the end of directed edges in steps of 2 degrees, + 1; 0 = not worked out yet */
    headings: Uint8Array;
}

export type RouteDirection = 'straight' | 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'uturn';
/** keep: a fork or a ramp; square: across an open place; continue: the street's name changes */
export type RouteStepKind = 'start' | 'turn' | 'keep' | 'continue' | 'roundabout' | 'steps' | 'escalator' | 'square' | 'arrive';

/** One instruction as data; the screen makes the sentence */
export interface RouteStep {
    kind: RouteStepKind;
    direction?: RouteDirection;
    /** Roundabouts: which exit to take */
    exit?: number;
    /** Steps and escalators: climbing? Left out where it isn't known */
    up?: boolean;
    name?: WayName;
    way?: WayKind;
    tunnel?: boolean;
    /** From this instruction to the next one */
    metres: number;
    seconds: number;
    /** Where it starts, as an index into the route's points */
    at: number;
    /** The start: which way to set out, and whether the street named is still some steps off */
    heading?: number;
    beside?: boolean;
}

export interface Route {
    mode: TravelMode;
    metres: number;
    seconds: number;
    /** Metres climbed and descended, roughly */
    climb: number;
    descent: number;
    /** Where it was asked from */
    from: MapPoint;
    points: MapPoint[];
    steps: RouteStep[];
    /** Metres between the places asked for and the nearest usable way: to be drawn dotted */
    startGap: number;
    endGap: number;
}

export interface RouteOptions {
    walkKmh?: number;
    /** For wheelchairs, pushchairs and sore knees: stairs and escalators only if there is no other way */
    avoidSteps?: boolean;
}

const utf8 = (bytes: Uint8Array): string => {
    let text = '';
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i++];
        if (b < 0x80) text += String.fromCharCode(b);
        else if (b < 0xe0) text += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
        else if (b < 0xf0) text += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        else text += String.fromCodePoint(((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
    }
    return text;
};

export const loadGraph = (file: ArrayBuffer): RoutingGraph => {
    const head = new DataView(file);
    if (file.byteLength < HEADER_BYTES || head.getUint32(0, true) !== MAGIC) throw new Error('Not a routing graph');
    if (head.getUint32(4, true) !== FORMAT) throw new Error(`Routing graph format ${head.getUint32(4, true)} is not supported`);
    const [nodes, edges, banCount, shapeBytes, nameBytes] = [8, 12, 16, 20, 24].map(at => head.getUint32(at, true));
    let at = HEADER_BYTES;
    const take = (count: number, size: number) => {
        const start = at;
        at += count * size;
        if (at > file.byteLength) throw new Error('The routing graph is cut short');
        return start;
    };
    const lat = new Int32Array(file, take(nodes, 4), nodes);
    const lng = new Int32Array(file, take(nodes, 4), nodes);
    const from = new Uint32Array(file, take(edges, 4), edges);
    const to = new Uint32Array(file, take(edges, 4), edges);
    const shapeAt = new Uint32Array(file, take(edges + 1, 4), edges + 1);
    const banPairs = new Uint32Array(file, take(banCount * 2, 4), banCount * 2);
    const height = new Int16Array(file, take(nodes, 2), nodes);
    const decimetres = new Uint16Array(file, take(edges, 2), edges);
    const flags = new Uint16Array(file, take(edges, 2), edges);
    const name = new Uint16Array(file, take(edges, 2), edges);
    const kind = new Uint8Array(file, take(edges, 1), edges);
    const kmh = new Uint8Array(file, take(edges, 1), edges);
    const nodeFlags = new Uint8Array(file, take(nodes, 1), nodes);
    const shapes = new Uint8Array(file, take(shapeBytes, 1), shapeBytes);
    const names = (JSON.parse(utf8(new Uint8Array(file, take(nameBytes, 1), nameBytes))) as string[][])
        .map(([ar, en, tr]) => ({ ar, en, tr }));

    const bans = new Map<number, number[]>();
    for (let i = 0; i < banPairs.length; i += 2) bans.set(banPairs[i], [...(bans.get(banPairs[i]) ?? []), banPairs[i + 1]]);

    const firstLeaving = new Uint32Array(nodes + 1);
    for (let e = 0; e < edges; e++) {
        firstLeaving[from[e] + 1]++;
        firstLeaving[to[e] + 1]++;
    }
    for (let n = 0; n < nodes; n++) firstLeaving[n + 1] += firstLeaving[n];
    const next = firstLeaving.slice();
    const leaving = new Uint32Array(edges * 2);
    for (let e = 0; e < edges; e++) {
        leaving[next[from[e]]++] = e * 2;
        leaving[next[to[e]]++] = e * 2 + 1;
    }
    return {
        nodes, edges, lat, lng, from, to, shapeAt, height, decimetres, flags, name, kind, kmh, nodeFlags, shapes, names, bans,
        firstLeaving, leaving, headings: new Uint8Array(edges * 4),
    };
};

/** The line of an edge as [lat, lng, lat, lng, ...], from its first node to its last */
const edgeLine = (g: RoutingGraph, edge: number): number[] => {
    const a = g.from[edge], b = g.to[edge];
    const line = [g.lat[a] / 1e6, g.lng[a] / 1e6];
    let x = Math.round(line[1] / SHAPE_UNIT), y = Math.round(line[0] / SHAPE_UNIT);
    let at = g.shapeAt[edge];
    const end = g.shapeAt[edge + 1];
    const read = () => {
        let value = 0, shift = 0, byte;
        do {
            byte = g.shapes[at++];
            value |= (byte & 127) << shift;
            shift += 7;
        } while (byte > 127);
        return (value >>> 1) ^ -(value & 1);
    };
    while (at < end) {
        x += read();
        y += read();
        line.push(y * SHAPE_UNIT, x * SHAPE_UNIT);
    }
    line.push(g.lat[b] / 1e6, g.lng[b] / 1e6);
    return line;
};

const metresBetween = (latA: number, lngA: number, latB: number, lngB: number) => {
    const y = latB - latA, x = (lngB - lngA) * Math.cos(((latA + latB) / 2) * RAD);
    return Math.sqrt(x * x + y * y) * LAT_METRES;
};

const headingBetween = (latA: number, lngA: number, latB: number, lngB: number) =>
    (Math.atan2((lngB - lngA) * Math.cos(latA * RAD), latB - latA) / RAD + 360) % 360;

/** Heading of a directed edge where it starts (end = 0) or ends (end = 1), taken over some metres so that a kink at the corner doesn't count */
const headingOf = (g: RoutingGraph, directed: number, end: 0 | 1): number => {
    const slot = directed * 2 + end;
    if (!g.headings[slot]) {
        const line = edgeLine(g, directed >> 1);
        const n = line.length / 2;
        // Walk away from the corner in question, whichever end of the stored line it is
        const fromFirst = (directed & 1) === end;
        const pick = (i: number) => (fromFirst ? i : n - 1 - i) * 2;
        let i = 1;
        while (i < n - 1 && metresBetween(line[pick(0)], line[pick(0) + 1], line[pick(i)], line[pick(i) + 1]) < 12) i++;
        let heading = headingBetween(line[pick(0)], line[pick(0) + 1], line[pick(i)], line[pick(i) + 1]);
        if (end) heading = (heading + 180) % 360;
        g.headings[slot] = (Math.round(heading / 2) % 180) + 1;
    }
    return (g.headings[slot] - 1) * 2;
};

/** -180..180, positive to the right */
const turnAngle = (g: RoutingGraph, before: number, after: number) =>
    ((headingOf(g, after, 0) - headingOf(g, before, 1) + 540) % 360) - 180;

interface Snap {
    edge: number;
    /** 0 at the edge's first node, 1 at its last */
    along: number;
    gap: number;
    point: MapPoint;
}

const snap = (g: RoutingGraph, place: MapPoint, mode: TravelMode, mainland = false): Snap | null => {
    const usable = mode === 'foot' ? FOOT_FORWARD | FOOT_BACK : CAR_FORWARD | CAR_BACK;
    const scale = Math.cos(place.lat * RAD) * LAT_METRES / 1e6, latScale = LAT_METRES / 1e6;
    const lat = place.lat * 1e6, lng = place.lng * 1e6;
    let best: Snap | null = null, bestScore = SNAP_LIMIT_METRES;
    for (let e = 0; e < g.edges; e++) {
        if (!(g.flags[e] & usable) || (mainland && g.flags[e] & ISLAND)) continue;
        // No point of an edge is farther from both its ends than half its length, which rules out nearly all of them
        const a = g.from[e], b = g.to[e], reach = bestScore + g.decimetres[e] / 20 + 2;
        const ya = (g.lat[a] - lat) * latScale, yb = (g.lat[b] - lat) * latScale;
        if ((ya > reach && yb > reach) || (ya < -reach && yb < -reach)) continue;
        const xa = (g.lng[a] - lng) * scale, xb = (g.lng[b] - lng) * scale;
        if (Math.min(xa * xa + ya * ya, xb * xb + yb * yb) > reach * reach) continue;

        const line = edgeLine(g, e);
        const extra = g.flags[e] & TUNNEL ? TUNNEL_SNAP_METRES : 0;
        let walked = 0, total = 0, at = 0, gap = Infinity, point = place;
        for (let i = 2; i < line.length; i += 2) {
            const x0 = (line[i - 1] - place.lng) * scale * 1e6, y0 = (line[i - 2] - place.lat) * LAT_METRES;
            const dx = (line[i + 1] - line[i - 1]) * scale * 1e6, dy = (line[i] - line[i - 2]) * LAT_METRES;
            const long = Math.sqrt(dx * dx + dy * dy);
            const t = long ? Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (long * long))) : 0;
            const away = Math.sqrt((x0 + dx * t) ** 2 + (y0 + dy * t) ** 2);
            if (away < gap) {
                gap = away;
                at = walked + long * t;
                point = { lat: line[i - 2] + (line[i] - line[i - 2]) * t, lng: line[i - 1] + (line[i + 1] - line[i - 1]) * t };
            }
            walked += long;
            total = walked;
        }
        if (gap + extra < bestScore) {
            bestScore = gap + extra;
            best = { edge: e, along: total ? at / total : 0, gap, point };
        }
    }
    return best;
};

/** Seconds for a directed edge */
const edgeSeconds = (g: RoutingGraph, directed: number, mode: TravelMode, walkMs: number): number => {
    const e = directed >> 1, metres = g.decimetres[e] / 10;
    if (mode === 'car') return metres / (g.kmh[e] / 3.6);
    if (g.kind[e] === STEPS || g.flags[e] & ESCALATOR) return metres / (walkMs * 0.55);
    // Tobler's hiking function, set to 1 on the flat. Short edges say nothing about the slope: the heights are 30 m coarse
    const rise = (g.height[g.to[e]] - g.height[g.from[e]]) * (directed & 1 ? -1 : 1);
    const slope = Math.max(-0.35, Math.min(0.35, rise / Math.max(metres, 60)));
    return metres / (walkMs * Math.exp(-3.5 * (Math.abs(slope + 0.05) - 0.05)));
};

/** How much longer than it is a way may feel when walking: quiet ways win over the edge of a main road */
const walkWeight = (g: RoutingGraph, e: number, avoidSteps: boolean, mosqueWeight: number): number => {
    const kind = g.kind[e], flags = g.flags[e];
    if (flags & MOSQUE) return mosqueWeight;
    if (avoidSteps && (kind === STEPS || flags & ESCALATOR)) return 30;
    // Ways inside the malls are for getting there, not for passing through
    if (flags & INDOOR) return 1.5;
    if (kind >= FIRST_WALKWAY) return 1;
    if (flags & TUNNEL) return 2.5;
    return kind <= SECONDARY ? 1.35 : kind <= TERTIARY ? 1.2 : 1.12;
};

const CAR_WALK_BITS = { foot: [FOOT_FORWARD, FOOT_BACK], car: [CAR_FORWARD, CAR_BACK] };

class Queue {
    private keys = new Float64Array(1024);
    private items = new Uint32Array(1024);
    size = 0;

    push(key: number, item: number) {
        if (this.size === this.keys.length) {
            const keys = new Float64Array(this.size * 2), items = new Uint32Array(this.size * 2);
            keys.set(this.keys);
            items.set(this.items);
            this.keys = keys;
            this.items = items;
        }
        const { keys, items } = this;
        let i = this.size++;
        while (i) {
            const parent = (i - 1) >> 1;
            if (keys[parent] <= key) break;
            keys[i] = keys[parent];
            items[i] = items[parent];
            i = parent;
        }
        keys[i] = key;
        items[i] = item;
    }

    get smallest() {
        return this.keys[0];
    }

    pop(): number {
        const { keys, items } = this;
        const top = items[0], size = --this.size, key = keys[size], item = items[size];
        let i = 0;
        for (;;) {
            let child = 2 * i + 1;
            if (child >= size) break;
            if (child + 1 < size && keys[child + 1] < keys[child]) child++;
            if (keys[child] >= key) break;
            keys[i] = keys[child];
            items[i] = items[child];
            i = child;
        }
        keys[i] = key;
        items[i] = item;
        return top;
    }
}

const NONE = 0xffffffff;

/** Null when there is no way, or when a place is farther than 3 km from any */
export const findRoute = (g: RoutingGraph, start: MapPoint, goal: MapPoint, mode: TravelMode, options: RouteOptions = {}): Route | null => {
    const route = findWay(g, start, goal, mode, options);
    if (!route) return null;
    route.from = { lat: start.lat, lng: start.lng };
    route.steps[0] = startStep(route, start);
    return route;
};

const findWay = (g: RoutingGraph, start: MapPoint, goal: MapPoint, mode: TravelMode, options: RouteOptions): Route | null => {
    const first = snap(g, start, mode), last = snap(g, goal, mode);
    if (!first || !last) return null;
    const islands = mode === 'foot' ? [first, last].filter(at => g.flags[at.edge] & ISLAND).length : 0;
    const route = islands === 1 ? null : search(g, goal, first, last, mode, options);
    if (route || !islands) return route;
    // Quarters cut off from the other footways: begin or end at the nearest street of the city around them
    const from = snap(g, start, mode, true), to = snap(g, goal, mode, true);
    return from && to && search(g, goal, from, to, mode, options);
};

/** A* over directed edges rather than crossings, so that turn bans and the time a turn takes come for free */
const search = (g: RoutingGraph, goal: MapPoint, first: Snap, last: Snap, mode: TravelMode, options: RouteOptions): Route | null => {
    const walkMs = (options.walkKmh ?? WALK_KMH) / 3.6;
    const car = mode === 'car';
    const [forwardBit, backBit] = CAR_WALK_BITS[mode];
    const blocked = car ? CAR_BLOCKED : FOOT_BLOCKED;
    const allowed = (directed: number) => !!(g.flags[directed >> 1] & (directed & 1 ? backBit : forwardBit));
    // Round the mosque, not through it: no way through for people in ihram or with bags, and the gates close at prayer times.
    // With an end inside, its ways still cost more, so that a goal at a gate is not reached through the whole building.
    const mosqueWeight = (g.flags[first.edge] | g.flags[last.edge]) & MOSQUE ? (options.avoidSteps ? 8 : 3) : 30;
    const cost = (directed: number) => edgeSeconds(g, directed, mode, walkMs)
        * (car ? 1 : walkWeight(g, directed >> 1, !!options.avoidSteps, mosqueWeight));
    // Downhill walking is up to a fifth faster than on the flat
    const fastest = car ? MAX_CAR_MS : walkMs * 1.2;

    const costs = new Float32Array(g.edges * 2).fill(Infinity);
    const before = new Uint32Array(g.edges * 2).fill(NONE);
    const done = new Uint8Array(g.edges * 2);
    const queue = new Queue();
    const goalLat = last.point.lat * 1e6, goalLng = last.point.lng * 1e6;
    const latScale = LAT_METRES / 1e6 / fastest, lngScale = latScale * Math.cos(goal.lat * RAD) * 0.998;
    const remaining = (node: number) => {
        const y = (g.lat[node] - goalLat) * latScale, x = (g.lng[node] - goalLng) * lngScale;
        return Math.sqrt(x * x + y * y);
    };
    const headOf = (directed: number) => (directed & 1 ? g.from[directed >> 1] : g.to[directed >> 1]);

    // The part of the first and the last edge that is really used
    const share = (at: Snap, directed: number) => (directed & 1 ? at.along : 1 - at.along);
    let bestCost = Infinity, bestBefore = NONE, bestLast = NONE;
    for (const directed of [first.edge * 2, first.edge * 2 + 1]) {
        if (!allowed(directed)) continue;
        if (first.edge === last.edge) {
            const ahead = share(first, directed) - share(last, directed);
            const direct = ahead * cost(directed);
            if (ahead >= 0 && direct < bestCost) {
                bestCost = direct;
                bestLast = directed;
            }
        }
        costs[directed] = share(first, directed) * cost(directed);
        queue.push(costs[directed] + remaining(headOf(directed)), directed);
    }

    while (queue.size && queue.smallest < bestCost) {
        const current = queue.pop();
        if (done[current]) continue;
        done[current] = 1;
        const node = headOf(current);
        if (g.nodeFlags[node] & blocked) continue;
        const so_far = costs[current];
        const from = g.firstLeaving[node], until = g.firstLeaving[node + 1];
        const banned = car ? g.bans.get(current) : undefined;
        let exits = 0;
        if (car) for (let i = from; i < until; i++) if (g.leaving[i] !== (current ^ 1) && allowed(g.leaving[i])) exits++;
        for (let i = from; i < until; i++) {
            const following = g.leaving[i];
            if (!allowed(following) || banned?.includes(following)) continue;
            const back = following === (current ^ 1);
            // Turning round in the road is for dead ends
            if (back && (!car || exits)) continue;
            let turn = 0;
            if (car) {
                if (back) turn = 20;
                else if (exits > 1) turn = 8 * (turnAngle(g, current, following) / 180) ** 2;
                if (g.nodeFlags[node] & SIGNAL) turn += 5;
            }
            if (following >> 1 === last.edge) {
                const total = so_far + turn + (1 - share(last, following)) * cost(following);
                if (total < bestCost) {
                    bestCost = total;
                    bestBefore = current;
                    bestLast = following;
                }
            }
            if (done[following]) continue;
            const total = so_far + turn + cost(following);
            if (total < costs[following]) {
                costs[following] = total;
                before[following] = current;
                queue.push(total + remaining(headOf(following)), following);
            }
        }
    }
    if (bestLast === NONE) return null;

    const path = [bestLast];
    for (let directed = bestBefore; directed !== NONE; directed = before[directed]) path.push(directed);
    path.reverse();
    return describe(g, path, first, last, mode, walkMs);
};

const directionOf = (angle: number): RouteDirection => {
    const size = Math.abs(angle);
    if (size < 20) return 'straight';
    if (size > 165) return 'uturn';
    const side = angle < 0 ? 'left' : 'right';
    return size < 50 ? `slight-${side}` : size < 125 ? side : `sharp-${side}`;
};

const describe = (g: RoutingGraph, path: number[], first: Snap, last: Snap, mode: TravelMode, walkMs: number): Route => {
    const [forwardBit, backBit] = CAR_WALK_BITS[mode];
    const points: MapPoint[] = [first.point], steps: RouteStep[] = [];
    let metres = 0, seconds = 0, climb = 0, descent = 0;
    let ring: RouteStep | null = null;
    /** The street name given last: it isn't repeated after an unnamed stretch in between */
    let announced = 0;
    /** The heights wobble by some metres from roof to roof: only rises and falls larger than this are climbing */
    const wobble = 8;
    let level: number | undefined;

    const nameOf = (directed: number): WayName | undefined => {
        const name = g.name[directed >> 1];
        return name ? g.names[name] : undefined;
    };
    /** What the way is for the walker: stairs, an escalator, a square, or 0 for anything else */
    const special = (directed: number): RouteStepKind | undefined => {
        const e = directed >> 1;
        if (mode === 'car') return undefined;
        return g.flags[e] & ESCALATOR ? 'escalator' : g.kind[e] === STEPS ? 'steps' : g.flags[e] & CROSSING ? 'square' : undefined;
    };

    const instruction = (previous: number | undefined, current: number): RouteStep | null => {
        const e = current >> 1, kind = special(current);
        const step: RouteStep = { kind: 'start', way: WAY_KINDS[g.kind[e]], metres: 0, seconds: 0, at: points.length - 1 };
        const name = nameOf(current);
        if (name) step.name = name;
        if (g.flags[e] & TUNNEL) step.tunnel = true;
        if (kind === 'steps' || kind === 'escalator') {
            // Ground heights are 30 m coarse: a metre's difference says nothing about a flight of stairs
            const rise = g.height[g.to[e]] - g.height[g.from[e]];
            const climbs = g.flags[e] & (CLIMBS | FALLS) ? !!(g.flags[e] & CLIMBS) : Math.abs(rise) > 1 ? rise > 0 : undefined;
            if (climbs !== undefined) step.up = climbs !== !!(current & 1);
        }
        if (previous === undefined) return step;

        const node = current & 1 ? g.to[e] : g.from[e];
        const angle = turnAngle(g, previous, current);
        step.direction = directionOf(angle);
        const wasRing = mode === 'car' && g.flags[previous >> 1] & ROUNDABOUT, isRing = mode === 'car' && g.flags[e] & ROUNDABOUT;
        // A fork needs a word only where going straight on would be wrong, or for drivers where two ways look alike
        const margin = mode === 'car' ? 20 : -5;
        let others = 0;
        /** How the ways that could be mistaken for this one turn off */
        const rivals: number[] = [];
        for (let i = g.firstLeaving[node]; i < g.firstLeaving[node + 1]; i++) {
            const other = g.leaving[i];
            if (other === (previous ^ 1) || other === current || !(g.flags[other >> 1] & (other & 1 ? backBit : forwardBit))) continue;
            others++;
            const aside = turnAngle(g, previous, other);
            if (Math.abs(aside) < Math.abs(angle) + margin) rivals.push(aside);
        }
        if (isRing) {
            if (!wasRing) return { ...step, kind: 'roundabout', exit: 0 };
            if (ring && others) ring.exit!++;
            return null;
        }
        if (wasRing && ring) {
            // The ring and the road after it are one instruction: "third exit, onto ..."
            ring.exit!++;
            ring.name = step.name;
            ring.way = step.way;
            ring = null;
            return null;
        }
        if (kind && kind !== special(previous)) {
            return { ...step, kind, direction: others || Math.abs(angle) >= 50 ? step.direction : 'straight' };
        }
        if (step.direction === 'uturn') return { ...step, kind: 'turn' };
        if (others && Math.abs(angle) >= 50) return { ...step, kind: 'turn' };
        const onto = g.name[e], sameName = !!onto && onto === announced;
        if (rivals.length && !sameName && Math.abs(angle) >= 10) {
            // Left or right of the others: both branches of a fork may bend to the same side
            const direction = rivals.every(other => other > angle) ? 'slight-left' : rivals.every(other => other < angle) ? 'slight-right' : 'straight';
            return { ...step, kind: 'keep', direction };
        }
        if (Math.abs(angle) >= 50 && !others && mode === 'car') return null;
        if (onto && !sameName && !(g.flags[e] & LINK)) return { ...step, kind: 'continue' };
        return null;
    };

    path.forEach((directed, i) => {
        const e = directed >> 1;
        const step = instruction(path[i - 1], directed);
        if (step) {
            steps.push(step);
            ring = step.kind === 'roundabout' ? step : null;
        }
        if ((step || i === 0) && g.name[e]) announced = g.name[e];
        const line = edgeLine(g, e);
        if (directed & 1) {
            const turned: number[] = [];
            for (let k = line.length - 2; k >= 0; k -= 2) turned.push(line[k], line[k + 1]);
            line.splice(0, line.length, ...turned);
        }
        const along = (at: Snap) => (directed & 1 ? 1 - at.along : at.along);
        const begin = i === 0 ? along(first) : 0, end = i === path.length - 1 ? along(last) : 1;
        let total = 0;
        for (let k = 2; k < line.length; k += 2) total += metresBetween(line[k - 2], line[k - 1], line[k], line[k + 1]);
        let walked = 0;
        for (let k = 2; k < line.length - 2; k += 2) {
            walked += metresBetween(line[k - 2], line[k - 1], line[k], line[k + 1]);
            if (walked > begin * total && walked < end * total) points.push({ lat: line[k], lng: line[k + 1] });
        }
        if (i < path.length - 1) points.push({ lat: line[line.length - 2], lng: line[line.length - 1] });
        else points.push(last.point);

        const used = end - begin;
        const edgeMetres = (g.decimetres[e] / 10) * used;
        let edgeTime = edgeSeconds(g, directed, mode, walkMs) * used;
        if (mode === 'car' && i < path.length - 1) {
            if (g.nodeFlags[directed & 1 ? g.from[e] : g.to[e]] & SIGNAL) edgeTime += 5;
            edgeTime += 8 * (turnAngle(g, directed, path[i + 1]) / 180) ** 2;
        }
        const [low, high] = directed & 1 ? [g.to[e], g.from[e]] : [g.from[e], g.to[e]];
        level ??= g.height[low] + (g.height[high] - g.height[low]) * begin;
        const change = g.height[low] + (g.height[high] - g.height[low]) * end - level;
        if (Math.abs(change) >= wobble) {
            if (change > 0) climb += change;
            else descent -= change;
            level += change;
        }
        metres += edgeMetres;
        seconds += edgeTime;
        steps[steps.length - 1].metres += edgeMetres;
        steps[steps.length - 1].seconds += edgeTime;
    });
    steps.push({ kind: 'arrive', metres: 0, seconds: 0, at: points.length - 1 });
    return {
        mode, metres, seconds, climb, descent, from: first.point, points, steps: joinSmallSteps(steps, points, mode),
        startGap: first.gap, endGap: last.gap,
    };
};

/** The point this many metres down a line, or its end */
const pointAlong = (line: MapPoint[], metres: number): MapPoint => {
    let left = metres, here = line[0];
    for (let i = 1; i < line.length && left > 0; i++) {
        const long = metresBetween(here.lat, here.lng, line[i].lat, line[i].lng);
        const t = long > left ? left / long : 1;
        here = { lat: here.lat + (line[i].lat - here.lat) * t, lng: here.lng + (line[i].lng - here.lng) * t };
        left -= long;
    }
    return here;
};

/** -180..180 between coming into one point of a line and leaving another, looked at over some metres on either side */
const turnOver = (points: MapPoint[], first: number, last: number, over = 15): number => {
    const a = points[first], b = points[last];
    const before = pointAlong(points.slice(0, first + 1).reverse(), over), after = pointAlong(points.slice(last), over);
    return ((headingBetween(b.lat, b.lng, after.lat, after.lng) - headingBetween(before.lat, before.lng, a.lat, a.lng) + 540) % 360) - 180;
};

/** Below this, a left and a right right after each other only lead round a corner of the drawing */
const SIDESTEP_DEGREES = 30;

/** From this far to the side it is another street, not the other end of a crossing */
const SIDESTEP_METRES = { foot: 8, car: 10 };

/** Crossings are drawn as two corners a few metres apart: "left, then right" is no instruction at all, or a single turn */
const joinSmallSteps = (steps: RouteStep[], points: MapPoint[], mode: TravelMode): RouteStep[] => {
    const short = mode === 'foot' ? 12 : 20;
    const out: RouteStep[] = [], rest = steps.slice();
    const side = (step: RouteStep) => (step.direction?.endsWith('left') ? -1 : step.direction?.endsWith('right') ? 1 : 0);
    const plain = (s?: RouteStep) => !!s && (s.kind === 'turn' || s.kind === 'keep' || s.kind === 'continue');
    for (let step = rest.shift(); step; step = rest.shift()) {
        const next = rest[0], previous = out[out.length - 1];
        // Round the corner to the stairs, or stairs with a landing: one instruction
        const climbing = next?.kind === 'steps' || next?.kind === 'escalator' || next?.kind === 'square';
        const landing = step.kind === next?.kind && step.up === next.up;
        if (previous && climbing && next.direction === 'straight' && step.metres < short && (step.kind === 'turn' || landing)) {
            rest[0] = { ...next, direction: step.direction, at: step.at, metres: step.metres + next.metres, seconds: step.seconds + next.seconds };
            continue;
        }
        if (previous && plain(step) && step.metres < short) {
            if (plain(next) && side(step) * side(next) < 0) {
                const angle = turnOver(points, step.at, next.at);
                const metres = step.metres + next.metres, seconds = step.seconds + next.seconds;
                if (Math.abs(angle) >= SIDESTEP_DEGREES) {
                    // Looked at again as one turn, which may be short as well
                    rest[0] = { ...next, kind: 'turn', direction: directionOf(angle), at: step.at, metres, seconds };
                    continue;
                }
                rest.shift();
                if (step.kind === 'turn' && step.metres >= SIDESTEP_METRES[mode]) {
                    out.push({ ...next, kind: 'keep', direction: side(step) < 0 ? 'slight-left' : 'slight-right', at: step.at, metres, seconds });
                    continue;
                }
                if (next.name && next.name !== out.reduce<WayName | undefined>((name, done) => done.name ?? name, undefined)) {
                    out.push({ ...next, kind: 'continue', direction: 'straight', at: step.at, metres, seconds });
                    continue;
                }
                previous.metres += metres;
                previous.seconds += seconds;
                continue;
            }
            if (step.kind !== 'turn') {
                previous.metres += step.metres;
                previous.seconds += step.seconds;
                continue;
            }
        }
        out.push({ ...step });
    }
    return out;
};

export interface RouteProgress {
    /** Metres between the position and the route: a new route is due when it stays above some 40 m */
    off: number;
    metresLeft: number;
    secondsLeft: number;
    /** Index of the instruction that comes next, and how far away it is */
    nextStep: number;
    metresToNext: number;
    /** The position moved onto the route, and the index of the route's point that comes after it */
    point: MapPoint;
    leg: number;
}

/** Close enough to a street to be on it, for the phone's position */
export const ON_STREET_METRES = 15;

/** The first instruction as seen from where somebody stands: towards the route and some steps along it */
export const startStep = (route: Route, from: MapPoint): RouteStep => {
    const { off, point, leg } = routeProgress(route, from);
    const beside = off > ON_STREET_METRES, stands = beside ? from : point;
    const ahead = pointAlong([point, ...route.points.slice(leg)], ON_STREET_METRES);
    return { ...route.steps[0], heading: headingBetween(stands.lat, stands.lng, ahead.lat, ahead.lng), beside };
};

/** Where on the route somebody is */
export const routeProgress = (route: Route, position: MapPoint): RouteProgress => {
    const scale = Math.cos(position.lat * RAD) * LAT_METRES;
    const walked = [0];
    let off = Infinity, at = 0, point = position, leg = route.points.length;
    for (let i = 1; i < route.points.length; i++) {
        const a = route.points[i - 1], b = route.points[i];
        const x = (a.lng - position.lng) * scale, y = (a.lat - position.lat) * LAT_METRES;
        const dx = (b.lng - a.lng) * scale, dy = (b.lat - a.lat) * LAT_METRES;
        const long = Math.sqrt(dx * dx + dy * dy);
        const t = long ? Math.max(0, Math.min(1, -(x * dx + y * dy) / (long * long))) : 0;
        const away = Math.sqrt((x + dx * t) ** 2 + (y + dy * t) ** 2);
        if (away < off) {
            off = away;
            at = walked[i - 1] + long * t;
            leg = i;
            point = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
        }
        walked.push(walked[i - 1] + long);
    }
    let nextStep = route.steps.findIndex((step, i) => i > 0 && walked[step.at] > at);
    if (nextStep < 0) nextStep = route.steps.length - 1;
    const metresToNext = Math.max(0, walked[route.steps[nextStep].at] - at);
    const current = route.steps[nextStep - 1];
    let secondsLeft = current?.metres ? current.seconds * Math.min(1, metresToNext / current.metres) : 0;
    for (let i = nextStep; i < route.steps.length; i++) secondsLeft += route.steps[i].seconds;
    return { off, metresLeft: Math.max(0, walked[walked.length - 1] - at), secondsLeft, nextStep, metresToNext, point, leg };
};
