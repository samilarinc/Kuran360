import { findRoute, loadGraph, routeProgress, startStep } from '@/utils/routing';

/* eslint-disable no-bitwise -- writes a binary file */
const FOOT = 3, CAR = 12, CAR_ONE_WAY = 4, TUNNEL = 16, ROUNDABOUT = 256, ISLAND = 4096, MOSQUE = 8192, CLIMBS = 16384;
const KINDS = { primary: 2, residential: 6, footway: 11, steps: 13 };
const CAR_BLOCKED = 2;
/** About 111 m: the test towns are drawn on a grid of these, [east, north] */
const BLOCK = 0.001;
const ORIGIN = { lat: 0.01, lng: 0.01 };

interface TestEdge {
    from: number;
    to: number;
    flags?: number;
    kind?: keyof typeof KINDS;
    name?: number;
    kmh?: number;
}

const place = ([east, north]: number[]) => ({ lat: ORIGIN.lat + north * BLOCK, lng: ORIGIN.lng + east * BLOCK });

/** The same bytes scripts/build_map_pack.py writes, for straight edges */
const graphFile = (
    nodes: number[][],
    edges: TestEdge[],
    { bans = [], heights = [], nodeFlags = {}, names = [] }:
        { bans?: number[][]; heights?: number[]; nodeFlags?: Record<number, number>; names?: string[] } = {},
): ArrayBuffer => {
    const text = Array.from(Buffer.from(JSON.stringify([['', '', ''], ...names.map(name => ['شارع', name, ''])])));
    const bytes: number[] = [];
    const put = (value: number, size: number) => {
        for (let i = 0; i < size; i++) bytes.push(Math.floor(value / 256 ** i) & 255);
    };
    const all = (values: number[], size: number) => values.forEach(value => put(value, size));
    all([0x3036334b, 1, nodes.length, edges.length, bans.length, 0, text.length, 0], 4);
    all(nodes.map(n => Math.round(place(n).lat * 1e6)), 4);
    all(nodes.map(n => Math.round(place(n).lng * 1e6)), 4);
    all(edges.map(e => e.from), 4);
    all(edges.map(e => e.to), 4);
    all([...edges, 0].map(() => 0), 4);
    all(bans.flat(), 4);
    all(nodes.map((_, i) => heights[i] ?? 0), 2);
    all(edges.map(e => Math.round(Math.hypot(nodes[e.to][0] - nodes[e.from][0], nodes[e.to][1] - nodes[e.from][1]) * BLOCK * 1111950)), 2);
    all(edges.map(e => e.flags ?? FOOT + CAR), 2);
    all(edges.map(e => e.name ?? 0), 2);
    all(edges.map(e => KINDS[e.kind ?? 'residential']), 1);
    all(edges.map(e => e.kmh ?? 36), 1);
    all(nodes.map((_, i) => nodeFlags[i] ?? 0), 1);
    bytes.push(...text);
    return new Uint8Array(bytes).buffer;
};

// 3 - 4 - 5
// |   |   |
// 0 - 1 - 2
const GRID = [[0, 0], [2, 0], [4, 0], [0, 2], [2, 2], [4, 2]];
const STREETS: TestEdge[] = [
    { from: 0, to: 1, name: 1 }, { from: 1, to: 2, name: 1 }, { from: 3, to: 4, name: 2 }, { from: 4, to: 5, name: 2 },
    { from: 0, to: 3 }, { from: 1, to: 4, name: 3 }, { from: 2, to: 5 },
];
const NAMES = ['South Street', 'North Street', 'Middle Street'];
const grid = (change: Record<number, Partial<TestEdge>> = {}, more: Parameters<typeof graphFile>[2] = {}) =>
    loadGraph(graphFile(GRID, STREETS.map((edge, i) => ({ ...edge, ...change[i] })), { names: NAMES, ...more }));

describe('routing', () => {
    it('refuses a file that is no graph or is cut short', () => {
        expect(() => loadGraph(new ArrayBuffer(100))).toThrow('Not a routing graph');
        expect(() => loadGraph(graphFile(GRID, STREETS).slice(0, 150))).toThrow('cut short');
    });

    it('finds the way and puts it into steps with names, turns and metres', () => {
        const route = findRoute(grid(), place([0.5, 0.05]), place([2.05, 1.5]), 'foot')!;
        expect(route.metres).toBeCloseTo(333, -1);
        expect(route.seconds).toBeCloseTo(route.metres / (4.8 / 3.6), 0);
        expect(route.steps.map(step => [step.kind, step.direction, step.name?.en])).toEqual([
            ['start', undefined, 'South Street'], ['turn', 'left', 'Middle Street'], ['arrive', undefined, undefined],
        ]);
        expect(route.steps[0].heading).toBe(90);
        expect(route.steps[0].metres).toBeCloseTo(167, -1);
        expect(route.startGap).toBeCloseTo(5.6, 0);
        expect(route.steps[0].name?.ar).toBe('شارع');
    });

    it('goes either way along a single street, but not against a one-way one by car', () => {
        const there = place([0.5, 0]), here = place([1.5, 0]);
        expect(findRoute(grid(), here, there, 'car')!.metres).toBeCloseTo(111, 0);
        const oneWay = grid({ 0: { flags: FOOT + CAR_ONE_WAY } });
        expect(findRoute(oneWay, here, there, 'foot')!.metres).toBeCloseTo(111, 0);
        // On to the corner, round the block and into the street again from its start
        expect(findRoute(oneWay, here, there, 'car')!.metres).toBeCloseTo(778, -1);
    });

    it('obeys turn bans when driving only', () => {
        // From South Street (edge 0 forwards) into Middle Street (edge 5 forwards)
        const banned = grid({}, { bans: [[0, 10]] });
        const from = place([0.5, 0]), to = place([2, 1.9]);
        expect(findRoute(banned, from, to, 'foot')!.metres).toBeCloseTo(378, -1);
        expect(findRoute(banned, from, to, 'car')!.points.some(p => Math.abs(p.lng - place([0, 0]).lng) < 1e-6)).toBe(true);
    });

    it('does not drive through bollards', () => {
        const blocked = grid({}, { nodeFlags: { 1: CAR_BLOCKED } });
        expect(findRoute(blocked, place([1, 0]), place([3, 0]), 'foot')!.metres).toBeCloseTo(222, 0);
        expect(findRoute(blocked, place([1, 0]), place([3, 0]), 'car')!.metres).toBeCloseTo(1112, -1);
    });

    it('walks round the mosque unless an end is inside it', () => {
        const mosque = grid({ 5: { flags: FOOT + MOSQUE } });
        const past = findRoute(mosque, place([1.9, 0]), place([1.9, 2]), 'foot')!;
        expect(past.metres).toBeCloseTo(645, -1);
        expect(findRoute(mosque, place([1.5, 0]), place([2, 1]), 'foot')!.metres).toBeCloseTo(167, -1);
    });

    it('names stairs, and goes round them when asked', () => {
        const stairs = grid({ 5: { kind: 'steps', flags: FOOT } }, { heights: [0, 0, 0, 20, 20, 20] });
        const from = place([1, 0]), to = place([1.6, 2]);
        const direct = findRoute(stairs, from, to, 'foot')!;
        expect(direct.steps.find(step => step.kind === 'steps')).toMatchObject({ up: true, direction: 'left' });
        expect(direct.climb).toBe(20);
        expect(findRoute(stairs, from, to, 'foot', { avoidSteps: true })!.steps.some(step => step.kind === 'steps')).toBe(false);
    });

    it('takes longer uphill than down', () => {
        const hill = grid({}, { heights: [0, 20, 40, 0, 20, 40] });
        const up = findRoute(hill, place([0, 0]), place([4, 0]), 'foot')!, down = findRoute(hill, place([4, 0]), place([0, 0]), 'foot')!;
        expect(up.seconds).toBeGreaterThan(down.seconds * 1.2);
        expect([up.climb, up.descent, down.descent]).toEqual([40, 0, 40]);
    });

    it('counts the exits of a roundabout', () => {
        const ring = CAR_ONE_WAY + ROUNDABOUT;
        // Driven anticlockwise: in from the south, out to the north, past the exit to the east
        const graph = loadGraph(graphFile(
            [[0, -3], [0, -0.2], [0.2, 0], [0, 0.2], [-0.2, 0], [3, 0], [0, 3]],
            [{ from: 0, to: 1 }, { from: 1, to: 2, flags: ring }, { from: 2, to: 3, flags: ring }, { from: 3, to: 4, flags: ring },
                { from: 4, to: 1, flags: ring }, { from: 2, to: 5 }, { from: 3, to: 6, name: 1 }],
            { names: ['Hill Road'] },
        ));
        const route = findRoute(graph, place([0, -2]), place([0, 2]), 'car')!;
        expect(route.steps.map(step => step.kind)).toEqual(['start', 'roundabout', 'arrive']);
        expect(route.steps[1]).toMatchObject({ exit: 2, name: { en: 'Hill Road' } });
    });

    it('starts on the street above rather than in the tunnel below', () => {
        const graph = loadGraph(graphFile(
            [[0, 0], [4, 0], [0, 0.3], [4, 0.3]],
            [{ from: 0, to: 1, flags: FOOT + CAR + TUNNEL }, { from: 2, to: 3 }, { from: 0, to: 2 }, { from: 1, to: 3 }],
        ));
        expect(findRoute(graph, place([1, 0]), place([3, 0]), 'car')!.metres).toBeCloseTo(222, 0);
        expect(findRoute(graph, place([1, 0]), place([3, 0]), 'car')!.startGap).toBeCloseTo(33, 0);
    });

    it('says so when there is no way', () => {
        const islands = loadGraph(graphFile([[0, 0], [1, 0], [5, 0], [6, 0]], [{ from: 0, to: 1 }, { from: 2, to: 3 }]));
        expect(findRoute(islands, place([0, 0]), place([6, 0]), 'foot')).toBeNull();
        expect(findRoute(grid(), place([0, 0]), place([400, 0]), 'foot')).toBeNull();
    });

    it('walks within a cut-off quarter, and leaves it from the nearest street outside', () => {
        const graph = loadGraph(graphFile(
            [[0, 0], [2, 0], [0, 0.5], [2, 0.5], [6, 0.5]],
            [{ from: 0, to: 1, flags: FOOT + ISLAND }, { from: 2, to: 3 }, { from: 3, to: 4 }],
        ));
        expect(findRoute(graph, place([0, 0]), place([2, 0]), 'foot')!.startGap).toBeCloseTo(0, 0);
        const out = findRoute(graph, place([1, 0]), place([6, 0.5]), 'foot')!;
        expect(out.startGap).toBeCloseTo(56, 0);
        expect(out.metres).toBeCloseTo(556, -1);
    });

    /** The instructions along a chain of nodes, with a side street at each so that turns are worth a word */
    const words = (line: number[][], mode: 'foot' | 'car' = 'foot', sides: number[][] = []) => {
        const nodes = [...line, ...sides.map(([, east, north]) => [east, north])];
        const edges = [
            ...line.slice(1).map((_, i) => ({ from: i, to: i + 1 })),
            ...sides.map(([at], i) => ({ from: at, to: line.length + i })),
        ];
        const route = findRoute(loadGraph(graphFile(nodes, edges)), place(line[0]), place(line[line.length - 1]), mode)!;
        return route.steps.slice(1, -1).map(({ kind, direction }) => `${kind} ${direction}`);
    };

    it('keeps a turn whose corner is drawn with a small step to the other side', () => {
        // Some 9 m to the left, then sharply back to the right
        const line = [[0, 0], [0, 2], [-0.08, 2], [2, 3]];
        expect(words(line, 'foot', [[1, 0, 4], [2, -2, 2]])).toEqual(['turn right']);
    });

    it('says nothing of a crossing drawn askew, and tells a neighbouring street apart from it', () => {
        expect(words([[0, 0], [0, 2], [0.04, 2], [0.04, 4]], 'foot', [[1, 0, 4], [2, 2, 2]])).toEqual([]);
        expect(words([[0, 0], [0, 2], [0.1, 2], [0.1, 4]], 'foot', [[1, 0, 4], [2, 2, 2]])).toEqual(['keep slight-right']);
    });

    it('goes left or right of the other branch, whichever way both bend', () => {
        // Both to the right: this one by 20 degrees, the other by 35
        expect(words([[0, 0], [0, 2], [0.68, 3.88]], 'car', [[1, 1.15, 3.64]])).toEqual(['keep slight-left']);
        expect(words([[0, 0], [0, 2], [1.15, 3.64]], 'car', [[1, 0.68, 3.88]])).toEqual(['keep slight-right']);
    });

    it('sets out along the street, or towards it from farther off', () => {
        const route = findRoute(grid(), place([1, 0.1]), place([2, 1.5]), 'foot')!;
        expect(route.steps[0]).toMatchObject({ beside: false, heading: 90 });
        const away = findRoute(grid(), place([1, -0.5]), place([2, 1.5]), 'foot')!;
        expect(away.steps[0].beside).toBe(true);
        expect(away.steps[0].heading).toBeLessThan(30);
        // By then at the street
        expect(startStep(away, place([1, 0]))).toMatchObject({ beside: false, heading: 90 });
    });

    it('takes the first steps, not the whole street, for the way to set out', () => {
        // 30 m north, then round the corner and a long way east on the same street
        const graph = loadGraph(graphFile([[0, 0], [0, 0.3], [6, 0.3]], [{ from: 0, to: 1 }, { from: 1, to: 2 }]));
        expect(findRoute(graph, place([0, 0]), place([6, 0.3]), 'foot')!.steps[0].heading).toBeCloseTo(0, 0);
    });

    it('says the turn and the stairs right behind it in one', () => {
        const nodes = [[0, 0], [0, 2], [0.05, 2], [1, 2], [0, 4]];
        const edges: TestEdge[] = [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 3, kind: 'steps', flags: FOOT + CLIMBS }, { from: 1, to: 4 }];
        const route = findRoute(loadGraph(graphFile(nodes, edges)), place([0, 0]), place([1, 2]), 'foot')!;
        expect(route.steps).toMatchObject([{ kind: 'start' }, { kind: 'steps', direction: 'right', up: true }, { kind: 'arrive' }]);
    });

    it('knows which way stairs climb from the map, and says nothing when it does not', () => {
        const stairs = (flags: number, heights: number[] = []) => {
            const graph = loadGraph(graphFile([[0, 0], [0, 1], [0, 2], [0, 3]], [{ from: 0, to: 1 }, { from: 1, to: 2, kind: 'steps', flags: FOOT + flags }, { from: 2, to: 3 }], { heights }));
            const up = (a: number, b: number) => findRoute(graph, place([0, a]), place([0, b]), 'foot')!.steps.find(({ kind }) => kind === 'steps')!.up;
            return [up(0, 3), up(3, 0)];
        };
        expect(stairs(CLIMBS, [0, 5, 0, 0])).toEqual([true, false]);
        expect(stairs(0, [0, 0, 5, 5])).toEqual([true, false]);
        expect(stairs(0, [0, 0, 1, 1])).toEqual([undefined, undefined]);
    });

    it('follows somebody along the route', () => {
        const route = findRoute(grid(), place([0, 0]), place([2, 1.9]), 'foot')!;
        const progress = routeProgress(route, place([1, 0.1]));
        expect(progress.off).toBeCloseTo(11, 0);
        expect(progress.metresLeft).toBeCloseTo(323, -1);
        expect(progress.metresToNext).toBeCloseTo(111, -1);
        expect(progress.secondsLeft).toBeCloseTo(route.seconds * 0.744, -1);
        expect(route.steps[progress.nextStep].kind).toBe('turn');
        const end = routeProgress(route, place([2, 1.9]));
        expect(route.steps[end.nextStep].kind).toBe('arrive');
        expect(end.metresLeft).toBeCloseTo(0, 0);
    });
});
