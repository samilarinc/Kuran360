import { moonShadowPath } from '@/utils/moonPath';

describe('moon shadow', () => {
    it('gives a half moon a straight edge', () => {
        expect(moonShadowPath(10, 2, { illum: 0.5, wax: true })).toContain('A 0 10');
    });

    it('covers the left of a waxing moon and the right of a waning one', () => {
        // The limb runs from top to bottom: sweep 0 passes the left, sweep 1 the right
        expect(moonShadowPath(10, 2, { illum: 0.2, wax: true })).toMatch(/^M 0 -12 A 12 12 0 0 0 0 12 L 0 10 A 6 10 0 0 0 0 -10 Z$/);
        expect(moonShadowPath(10, 2, { illum: 0.8, wax: false })).toMatch(/^M 0 -12 A 12 12 0 0 1 0 12/);
    });
});
