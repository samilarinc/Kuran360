import { slugToRoot, rootToSlug } from '../../src/utils/arabicText';

describe('slugToRoot', () => {
    it('round-trips a valid root', () => {
        expect(slugToRoot('k-t-b')).toBe('كتب');
        expect(slugToRoot(rootToSlug('كتب'))).toBe('كتب');
    });
    it('rejects Object.prototype property names', () => {
        expect(slugToRoot('constructor-valueOf')).toBeNull();
        expect(slugToRoot('toString')).toBeNull();
    });
    it('rejects empty and unknown slugs', () => {
        expect(slugToRoot('')).toBeNull();
        expect(slugToRoot('k-x-b')).toBeNull();
    });
});
