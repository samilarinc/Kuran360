import { KAABA_CENTER, polarFrom, START_LINE_BEARING, TawafTracker, TawafTrackerOptions } from '@/utils/tawafTracker';
import { placeAt, randomFrom, simulate, Walk } from './tawafSimulation';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
/** Well before the line, where the first location can't put the walker on the wrong side of it. */
const BEFORE = -60;
const runAll = (walk: Omit<Walk, 'seed'>) => SEEDS.map(seed => simulate({ from: BEFORE, ...walk, seed }));
const run = (walk: Omit<Walk, 'seed'>) => runAll(walk).map(({ reported }) => reported);
const share = <T>(items: T[], condition: (item: T) => boolean) => items.filter(condition).length / items.length;

/** Walks from one angle to another with exact locations; returns the angles where laps were reported. */
const walkExactly = (tracker: TawafTracker, from: number, to: number, at?: (angle: number) => void) => {
    const laps: number[] = [];
    for (let angle = from; angle <= to; angle += 2) {
        at?.(angle);
        if (tracker.addLocation((angle - from) * 500, placeAt(30, angle), 4)) laps.push(angle);
    }
    return laps;
};

describe('TawafTracker', () => {
    it('has the green light on the start line', () => {
        const { bearing, distance } = polarFrom(KAABA_CENTER, { latitude: 21.4222904, longitude: 39.8268401 });
        expect(Math.abs(bearing - START_LINE_BEARING)).toBeLessThan(2);
        expect(distance).toBeGreaterThan(60);
    });

    it.each([
        ['near the Kaaba', { radius: 20, accuracy: 5 }],
        ['farther out', { radius: 40, accuracy: 8 }],
        ['on an upper floor', { radius: 80, accuracy: 10 }],
        ['started on the other side', { radius: 25, accuracy: 8, from: -170 }],
    ])('counts seven laps %s', (_, walk) => {
        for (const laps of run(walk)) expect(laps).toHaveLength(7);
    });

    it('mostly counts right without a gyroscope and in a wheelchair', () => {
        for (const walk of [{ radius: 30, accuracy: 8, gyro: false }, { radius: 30, accuracy: 8, steps: false }]) {
            expect(share(run(walk), laps => laps.length === 7)).toBeGreaterThanOrEqual(0.9);
        }
    });

    it('says so when a wrong count comes from a poor signal', () => {
        for (const { reported, tracker } of runAll({ radius: 12, accuracy: 10 })) {
            if (reported.length !== 7) expect(tracker.doubtful).toBe(true);
        }
    });

    it('is far away outside the mosque', () => {
        const tracker = new TawafTracker();
        tracker.addLocation(0, { latitude: 41, longitude: 29 }, 10);
        expect(tracker.status).toBe('far');
        expect(tracker.farSince).toBe(0);
        expect(tracker.position).toBeNull();
    });
});

describe('starting around the line', () => {
    it.each([60, 90, 170])('does not count the way around to the line, started %i° past it', from => {
        // Past the line, around to it, then seven laps
        for (const laps of run({ radius: 25, accuracy: 8, from, laps: 8 })) {
            expect(laps).toHaveLength(7);
            expect(laps[6].at).toBeGreaterThan(7.9);
        }
    });

    it('counts the lap of someone starting on the line', () => {
        expect(walkExactly(new TawafTracker(), 4, 800)).toHaveLength(2);
    });

    it('says so when a start just past the line, by a location that may be wrong, counts as being on it', () => {
        expect(walkExactly(new TawafTracker(), 16, 400)).toHaveLength(1);
        for (const from of [20, 40]) {
            const walks = runAll({ radius: 25, accuracy: 8, from, laps: 8 });
            expect(share(walks, ({ reported, tracker }) => reported.length > 7 && !tracker.doubtful)).toBeLessThanOrEqual(0.1);
        }
    });

    it.each([15, 25])('rarely misses the first lap of someone starting just before the line at %i m', radius => {
        const walks = runAll({ radius, accuracy: 8, from: -10 });
        expect(share(walks, ({ reported }) => reported.length === 7)).toBeGreaterThanOrEqual(0.85);
        for (const { reported } of walks) expect(reported.length).toBeLessThanOrEqual(7);
    });

    it.each<[string, number, TawafTrackerOptions, boolean]>([
        ['just past the line', 26, {}, true],
        ['well past the line', 90, {}, false],
        ['in the middle of a tawaf, past the line', 90, { continuing: true }, true],
        ['in the middle of a tawaf, before the line', -90, { continuing: true }, false],
    ])('knows whether a lap may be left out: %s', (_, from, options, doubtful) => {
        const tracker = new TawafTracker(options);
        walkExactly(tracker, from, from + 20);
        expect(tracker.status).toBe('beforeLine');
        expect(tracker.doubtful).toBe(doubtful);
    });
});

describe('standing still and gaps in the locations', () => {
    it('counts nothing for someone standing still', () => {
        expect(simulate({ radius: 20, accuracy: 8, speed: 0, laps: 0, from: 10, seed: 1 }).reported).toHaveLength(0);
        const tracker = new TawafTracker();
        for (let second = 0; second < 1800; second++) {
            expect(tracker.addLocation(second * 1000, placeAt(30, 100), 8)).toBeNull();
        }
    });

    it.each([[120, true], [120, false], [600, true], [600, false], [1200, false]])(
        'counts no lap during a pause of %i s without locations (steps before it: %s)', (seconds, steps) => {
            for (const { reported } of runAll({ radius: 25, accuracy: 8, steps, pauses: [[3.4, seconds]], pauseLocations: false })) {
                expect(reported.some(lap => lap.paused)).toBe(false);
                expect(reported.length).toBeLessThanOrEqual(7);
                // From the pause on, the count is worth checking
                expect(reported.map(lap => lap.uncertain).slice(3)).not.toContain(false);
            }
        });

    it('counts no lap while shuffling about in a pause', () => {
        for (const laps of run({ radius: 25, accuracy: 8, pauses: [[3.4, 600]], pauseFidgeting: true })) {
            expect(laps.length).toBeLessThanOrEqual(7);
            expect(laps.some(lap => lap.paused)).toBe(false);
        }
    });

    it('counts nothing after minutes without any events', () => {
        const tracker = new TawafTracker();
        expect(walkExactly(tracker, -10, 200)).toHaveLength(0);
        for (let second = 0; second < 60; second++) {
            expect(tracker.addLocation(1_000_000 + second * 1000, placeAt(30, 200), 8)).toBeNull();
        }
        expect(tracker.doubtful).toBe(true);
    });

    it.each([true, false])('never counts too many after walking through a gap (steps: %s)', steps => {
        for (const { reported, tracker } of runAll({ radius: 20, accuracy: 8, steps, gap: [2.1, 4.1] })) {
            expect(reported.length).toBeLessThanOrEqual(7);
            expect(tracker.doubtful).toBe(true);
        }
    });
});

describe('uncertain counts', () => {
    it('stays uncertain for the rest of the tawaf', () => {
        for (const laps of run({ radius: 25, accuracy: 8, gap: [1.3, 1.6] })) {
            const first = laps.findIndex(lap => lap.uncertain);
            expect(first).toBeLessThanOrEqual(1);
            expect(laps.slice(first).every(lap => lap.uncertain)).toBe(true);
        }
    });

    it.each([[15, 8], [15, 12], [25, 12], [25, 16], [40, 16]])(
        'at %i m, an error of %i m reported as 8 m neither adds laps nor silently drops them', (radius, error) => {
            const walks = runAll({ radius, accuracy: 8, error, errorSeconds: 120 });
            expect(walks.filter(({ reported }) => reported.length > 7)).toHaveLength(0);
            expect(share(walks, ({ reported, tracker }) => reported.length < 7 && !tracker.doubtful)).toBeLessThanOrEqual(0.1);
        });

    it('notices when the phone turned a whole lap more than the locations show', () => {
        const tracker = new TawafTracker();
        for (let second = 0; second < 200; second++) {
            tracker.addLocation(second * 1000, placeAt(20, 90 + (second % 2)), 5);
            // Seen from the wrong place all the time; without steps only the total tells
            tracker.addMotion(second * 1000 + 500, 2, 0, 1);
        }
        expect(tracker.doubtful).toBe(true);
    });
});

describe('leaving the mosque', () => {
    const OUTSIDE = { latitude: KAABA_CENTER.latitude + 0.0054, longitude: KAABA_CENTER.longitude };

    it('freezes the count and notices the return', () => {
        for (const seed of SEEDS) {
            const { tracker, time } = simulate({ radius: 25, accuracy: 8, from: BEFORE, laps: 5, seed });
            const random = randomFrom(seed);
            const laps: unknown[] = [];
            let now = time;
            for (let second = 0; second < 2400; second++, now += 1000) {
                laps.push(tracker.addMotion(now, (random() - 0.4) * 20, 2, 1), tracker.addLocation(now, OUTSIDE, 8));
                if (second === 30) expect(tracker.status).not.toBe('far');
                if (second > 60) expect(tracker.status).toBe('far');
            }
            expect(tracker.farSince).toBe(time);
            expect(tracker.position).toBeNull();
            expect(tracker.doubtful).toBe(true);
            // Back a little farther on than where they left
            for (let second = 0; second < 60; second++, now += 1000) laps.push(tracker.addLocation(now, placeAt(25, 150), 8));
            expect(tracker.farSince).toBeNull();
            expect(laps.filter(Boolean)).toHaveLength(0);
        }
    });

    it('is not fooled by stray or poor locations outside', () => {
        const tracker = new TawafTracker();
        walkExactly(tracker, -10, 100);
        for (let second = 0; second < 300; second++) {
            const stray = second % 20 === 0;
            tracker.addLocation(60_000 + second * 1000, stray ? OUTSIDE : placeAt(30, 100), 8);
            tracker.addLocation(60_500 + second * 1000, { ...OUTSIDE, latitude: 21.44 }, 500);
            expect(tracker.status).not.toBe('far');
        }
    });
});

describe('laps added by hand', () => {
    const buttons = (tracker: TawafTracker, presses: Record<number, 'add' | 'remove'>) => (angle: number) => {
        if (presses[angle] === 'add') tracker.addedByHand();
        if (presses[angle] === 'remove') tracker.removedByHand();
    };

    it.each<[string, Record<number, 'add' | 'remove'>, number]>([
        ['does not count a lap twice that was added just before the line', { 340: 'add' }, 1],
        ['counts it again when it was taken back', { 300: 'add', 320: 'remove' }, 2],
        ['still knows it after a second one too many was taken back', { 300: 'add', 310: 'add', 320: 'remove' }, 1],
        ['counts the lap being walked after one was added early on', { 100: 'add' }, 2],
    ])('%s', (_, presses, laps) => {
        const tracker = new TawafTracker();
        expect(walkExactly(tracker, 0, 760, buttons(tracker, presses))).toHaveLength(laps);
    });
});
