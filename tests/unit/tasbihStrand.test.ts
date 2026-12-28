import {
    BEAD, countsOnRelease, GAP, hangCord, isPullStart, itemPath, markerAfter, PULL_DISTANCE, pullProgress, pullShift,
    restOffset, strandOf, undoesOnRelease, visibleItems,
} from '../../src/components/Tasbih/strand';
import { DHIKR_PRESETS } from '../../src/data/dhikrPresets';

const cord = hangCord(360, 98);
const markers = (lengths: number[], upTo: number) =>
    Array.from({ length: upTo + 1 }, (_, order) => [order, markerAfter(lengths, order)]).filter(([, marker]) => marker);

describe('strandOf', () => {
    it('strings neighbouring counted steps on one cord', () => {
        const { steps } = DHIKR_PRESETS.find(p => p.id === 'postPrayer')!;
        expect(strandOf(steps, 0)).toEqual({ firstStep: 0, lengths: [33, 33, 33, 1], before: 0 });
        expect(strandOf(steps, 2)).toEqual({ firstStep: 0, lengths: [33, 33, 33, 1], before: 66 });
    });

    it('starts a new cord after a step that is only read', () => {
        expect(strandOf([{ count: 5 }, {}, { count: 1 }, { count: 7 }], 3)).toEqual({ firstStep: 2, lengths: [1, 7], before: 1 });
    });

    it('has no end without a target', () => {
        expect(strandOf([{ unlimited: true }], 0).lengths).toEqual([Infinity]);
    });
});

describe('markerAfter', () => {
    it('puts a separator after every 33 and the head piece at both ends', () => {
        expect(markers([99], 99)).toEqual([[0, 'head'], [33, 'separator'], [66, 'separator'], [99, 'head']]);
        expect(markers([7], 7)).toEqual([[0, 'head'], [7, 'head']]);
    });

    it('leaves the 100th bead past the head piece', () => {
        const hundred = [[0, 'head'], [33, 'separator'], [66, 'separator'], [99, 'head']];
        expect(markers([100], 100)).toEqual(hundred);
        expect(markers([33, 33, 33, 1], 100)).toEqual(hundred);
    });

    it('separates the steps', () => {
        expect(markers([1, 33, 1], 35)).toEqual([[0, 'head'], [1, 'separator'], [34, 'separator'], [35, 'head']]);
    });
});

describe('beads on the cord', () => {
    it('leaves the gap between the pulled and the waiting beads', () => {
        expect(restOffset([99], { order: 11, kind: 'bead' }, 10)).toBe(GAP / 2);
        expect(restOffset([99], { order: 10, kind: 'bead' }, 10)).toBe(-GAP / 2);
        expect(restOffset([99], { order: 9, kind: 'bead' }, 10)).toBe(-GAP / 2 - BEAD);
    });

    it('draws only the beads near the gap, whatever the target', () => {
        const items = visibleItems([99999], 50000, cord.reach);
        expect(items.length).toBeLessThan(30);
        expect(visibleItems([33], 0, cord.reach)[0]).toEqual({ order: 0, kind: 'head' });
        expect(visibleItems([33], 33, cord.reach).every(item => item.order <= 33)).toBe(true);
    });

    it('has faded a bead out before it is dropped', () => {
        for (const pulled of [10, 33, 50]) {
            const path = itemPath(cord, [99], { order: pulled + cord.reach, kind: 'bead' });
            expect(path.opacity[path.positions.indexOf(pulled)]).toBe(0);
        }
    });

    it('gives every item a rising path from right to left', () => {
        visibleItems([Infinity], 33, cord.reach).forEach(item => {
            const { positions, x } = itemPath(cord, [Infinity], item);
            expect(positions.length).toBeGreaterThan(1);
            positions.slice(1).forEach((position, i) => {
                expect(position).toBeGreaterThan(positions[i]);
                expect(x[i + 1]).toBeLessThanOrEqual(x[i]);
            });
        });
    });

    it('hangs the cord from the edges, lowest in the middle', () => {
        expect(cord.at(0)).toMatchObject({ x: 0, y: 98 });
        expect(cord.at(-9999).x).toBeCloseTo(-180, -1);
        expect(cord.at(-9999).y).toBeLessThan(3);
    });
});

describe('pulling', () => {
    it('starts on a sideways drag only', () => {
        expect(isPullStart(-12, 4)).toBe(true);
        expect(isPullStart(-12, 14)).toBe(false);
        expect(isPullStart(-6, 0)).toBe(false);
    });

    it('counts past the threshold, to the left', () => {
        expect(pullShift(0, -PULL_DISTANCE, true, true)).toBe(1);
        expect(pullShift(0, -PULL_DISTANCE + 1, true, true)).toBe(0);
        expect(pullShift(0, -PULL_DISTANCE, false, true)).toBe(0);
        expect(pullProgress(-GAP * 3, true, true)).toBe(1);
    });

    it('takes a bead back to the right, but only where one can go', () => {
        expect(pullShift(0, PULL_DISTANCE, true, true)).toBe(-1);
        expect(pullShift(0, PULL_DISTANCE, true, false)).toBe(0);
        expect(pullProgress(GAP * 3, true, true)).toBe(-1);
        expect(pullProgress(GAP * 3, true, false)).toBeGreaterThan(-0.2);
        expect(pullProgress(-GAP * 3, false, true)).toBeLessThan(0.2);
        expect(undoesOnRelease(25, 0.6)).toBe(true);
        expect(undoesOnRelease(15, 0.6)).toBe(false);
        expect(undoesOnRelease(25, 0.1)).toBe(false);
    });

    it('puts the bead back when the finger turns around, without flickering at the threshold', () => {
        expect(pullShift(-1, PULL_DISTANCE - 5, true, true)).toBe(-1);
        expect(pullShift(-1, 5, true, true)).toBe(0);
        expect(pullShift(1, -5, true, true)).toBe(0);
        expect(pullShift(-1, -PULL_DISTANCE, true, true)).toBe(1);
        expect(pullShift(1, 30, true, true)).toBe(0);
    });

    it('counts a flick and a tap that slid, but no slow short drag', () => {
        expect(countsOnRelease(-20, -0.6, 300)).toBe(true);
        expect(countsOnRelease(10, 0.1, 120)).toBe(true);
        expect(countsOnRelease(-30, -0.05, 600)).toBe(false);
        expect(countsOnRelease(30, 0.6, 300)).toBe(false);
    });
});
