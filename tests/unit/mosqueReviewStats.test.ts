import {
    criterionAverage, EMPTY_MOSQUE_RATING, EMPTY_MOSQUE_STATS, isRatingComplete, mosqueDocId, mosqueFeatureVerdict, mosqueOverallAverage,
    MosqueRating, mosqueRatingDocument, mosqueRatingFromDocument, nextMosqueStats, normalizeMosqueStats, osmIdFromDocId,
} from '@/utils/mosqueReviewStats';

const rating = (overrides: Partial<MosqueRating> = {}): MosqueRating => ({ ...EMPTY_MOSQUE_RATING, ...overrides });

describe('mosqueReviewStats', () => {
    it('starts empty with every sum the rules expect', () => {
        expect(Object.keys(EMPTY_MOSQUE_STATS).sort()).toEqual([
            'accessibleNo', 'accessibleYes', 'cleanlinessCount', 'cleanlinessSum', 'count', 'khutbahCount', 'khutbahSum', 'parkingNo',
            'parkingYes', 'recitationCount', 'recitationSum', 'sermonCount', 'sermonSum', 'womenNo', 'womenYes', 'wuduNo', 'wuduYes',
        ]);
        expect(Object.values(EMPTY_MOSQUE_STATS).every(v => v === 0)).toBe(true);
        expect(normalizeMosqueStats(undefined)).toEqual(EMPTY_MOSQUE_STATS);
    });

    it('needs at least one star to be saved', () => {
        expect(isRatingComplete(rating({ women: true }))).toBe(false);
        expect(isRatingComplete(rating({ sermon: 3 }))).toBe(true);
    });

    it('counts only the criteria a rating has stars for', () => {
        const next = nextMosqueStats(null, null, rating({ khutbah: 4, cleanliness: 5, parking: false }));
        expect(next).toEqual({ ...EMPTY_MOSQUE_STATS, count: 1, khutbahSum: 4, khutbahCount: 1, cleanlinessSum: 5, cleanlinessCount: 1, parkingNo: 1 });
    });

    it('moves every sum and count by the difference from the previous rating', () => {
        const stored = { ...EMPTY_MOSQUE_STATS, count: 2, khutbahSum: 7, khutbahCount: 2, sermonSum: 3, sermonCount: 1, womenYes: 1 };
        const old = mosqueRatingDocument(rating({ khutbah: 3, sermon: 3, women: true }));
        const next = nextMosqueStats(stored, old, rating({ khutbah: 5, recitation: 4, women: false }));
        expect(next).toEqual({
            ...stored, khutbahSum: 9, sermonSum: 0, sermonCount: 0, recitationSum: 4, recitationCount: 1, womenYes: 0, womenNo: 1,
        });
    });

    it('averages each criterion over its own raters and the overall over rated criteria', () => {
        const stats = { ...EMPTY_MOSQUE_STATS, count: 3, khutbahSum: 12, khutbahCount: 3, sermonSum: 2, sermonCount: 1 };
        expect(criterionAverage(stats, 'khutbah')).toBe(4);
        expect(criterionAverage(stats, 'recitation')).toBe(0);
        expect(mosqueOverallAverage(stats)).toBe(3);
        expect(mosqueOverallAverage(EMPTY_MOSQUE_STATS)).toBe(0);
    });

    it('gives the majority answer, or null on a tie', () => {
        expect(mosqueFeatureVerdict({ ...EMPTY_MOSQUE_STATS, wuduYes: 2, wuduNo: 1 }, 'wudu')).toBe(true);
        expect(mosqueFeatureVerdict({ ...EMPTY_MOSQUE_STATS, wuduYes: 1, wuduNo: 2 }, 'wudu')).toBe(false);
        expect(mosqueFeatureVerdict(EMPTY_MOSQUE_STATS, 'wudu')).toBeNull();
    });

    it('stores unrated stars as null with every key present, and reads them back as 0', () => {
        const stored = mosqueRatingDocument(rating({ recitation: 4, accessible: true }));
        expect(stored).toEqual({
            khutbah: null, sermon: null, recitation: 4, cleanliness: null, women: null, wudu: null, parking: null, accessible: true,
        });
        expect(mosqueRatingFromDocument(stored)).toEqual(rating({ recitation: 4, accessible: true }));
    });

    it('maps OpenStreetMap ids to document ids and back', () => {
        expect(mosqueDocId('way/123')).toBe('way_123');
        expect(osmIdFromDocId('way_123')).toBe('way/123');
        expect(osmIdFromDocId('relation_9')).toBe('relation/9');
        expect(osmIdFromDocId('../x')).toBeNull();
        expect(osmIdFromDocId('node_12a')).toBeNull();
    });

    it('takes a rating back out of the sums', () => {
        const mine = rating({ khutbah: 4, women: true });
        const others = nextMosqueStats(null, null, rating({ khutbah: 2, wudu: false }));
        expect(nextMosqueStats(nextMosqueStats(others, null, mine), mine, null)).toEqual(others);
    });
});
