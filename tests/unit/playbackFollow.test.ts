import { extrapolatePosition, followAlignment, steadyPosition } from '@/utils/playbackFollow';

describe('extrapolatePosition', () => {
    it('follows the clock at the playback rate', () => {
        expect(extrapolatePosition(1000, 80, 1.5)).toBe(1120);
    });

    it('stops when the player stops reporting', () => {
        expect(extrapolatePosition(1000, 4000, 1)).toBe(1500);
    });
});

describe('steadyPosition', () => {
    it('keeps the shown position through a late report', () => {
        expect(steadyPosition(2000, 1850, 800)).toBe(2000);
    });

    it('moves on with a newer report', () => {
        expect(steadyPosition(2000, 2100, 800)).toBe(2100);
    });

    it('jumps back on a seek', () => {
        expect(steadyPosition(9000, 0, 800)).toBe(0);
    });
});

describe('followAlignment', () => {
    it('leaves a wholly visible verse where it is', () => {
        expect(followAlignment(0, 300, 600)).toBeNull();
        expect(followAlignment(300, 300.5, 600)).toBeNull();
    });

    it('centers a verse cut off by an edge', () => {
        expect(followAlignment(500, 200, 600)).toBe('center');
        expect(followAlignment(-50, 200, 600)).toBe('center');
    });

    it('starts a verse taller than the screen at the top', () => {
        expect(followAlignment(200, 900, 600)).toBe('start');
    });
});
