import {
    criterionScore, EMPTY_STATS, featureVerdict, initialStats, nextStats, normalizeStats, overallScore, ratingDocument, SadirvanRating,
} from '@/utils/sadirvanStats';

/** Stats as app versions before the towel feature stored them */
const OLD_STATS = {
    count: 0, cleanlinessSum: 0, comfortSum: 0, hotWaterYes: 0, hotWaterNo: 0, womenYes: 0, womenNo: 0, indoorYes: 0, indoorNo: 0,
};

const rating = (overrides: Partial<SadirvanRating> = {}): SadirvanRating => ({
    cleanliness: 4, comfort: 3, hotWater: true, women: null, indoor: false, towel: null, womenCleanliness: null, womenComfort: null, ...overrides,
});

describe('sadirvanStats', () => {
    it('starts a new şadırvan with the stats map every rule set accepts', () => {
        expect(initialStats()).toEqual(OLD_STATS);
    });

    it('reads missing towel sums as 0, so the feature shows as unanswered', () => {
        const stats = normalizeStats(OLD_STATS);
        expect(stats.towelYes).toBe(0);
        expect(stats.towelNo).toBe(0);
        expect(featureVerdict(stats, 'towel')).toBeNull();
        expect(normalizeStats(undefined)).toEqual(EMPTY_STATS);
    });

    it('gives the majority answer, or null on a tie', () => {
        expect(featureVerdict({ ...EMPTY_STATS, towelYes: 2, towelNo: 1 }, 'towel')).toBe(true);
        expect(featureVerdict({ ...EMPTY_STATS, towelYes: 1, towelNo: 2 }, 'towel')).toBe(false);
        expect(featureVerdict({ ...EMPTY_STATS, towelYes: 1, towelNo: 1 }, 'towel')).toBeNull();
    });

    it('keeps towel sums absent on an old document while nobody answers it', () => {
        const next = nextStats(OLD_STATS, null, rating());
        expect(next).toEqual({ ...OLD_STATS, count: 1, cleanlinessSum: 4, comfortSum: 3, hotWaterYes: 1, indoorNo: 1 });
    });

    it('adds towel sums to an old document with the first answer', () => {
        const next = nextStats(OLD_STATS, null, rating({ towel: true }));
        expect(next.towelYes).toBe(1);
        expect(next.towelNo).toBe(0);
    });

    it('keeps towel sums once present, even back at 0', () => {
        const stored = { ...OLD_STATS, count: 1, cleanlinessSum: 4, comfortSum: 3, towelYes: 1, towelNo: 0 };
        const next = nextStats(stored, { cleanliness: 4, comfort: 3, towel: true }, rating({ towel: null }));
        expect(next.count).toBe(1);
        expect(next.towelYes).toBe(0);
        expect(next.towelNo).toBe(0);
    });

    it('moves every sum by the difference from the previous rating', () => {
        const stored = { ...EMPTY_STATS, count: 2, cleanlinessSum: 7, comfortSum: 6, hotWaterNo: 1, towelNo: 1 };
        const old = { cleanliness: 3, comfort: 2, hotWater: false, women: null, indoor: null, towel: false };
        const next = nextStats(stored, old, rating({ towel: true }));
        expect(next).toEqual({ ...stored, cleanlinessSum: 8, comfortSum: 7, hotWaterYes: 1, hotWaterNo: 0, indoorNo: 1, towelYes: 1, towelNo: 0 });
    });

    it('leaves an unanswered towel out of the stored rating', () => {
        expect(ratingDocument(rating())).not.toHaveProperty('towel');
        expect(ratingDocument(rating({ towel: false })).towel).toBe(false);
        expect(ratingDocument(rating()).women).toBeNull();
    });

    it("scores the women's section on its own, from the raters who gave it stars", () => {
        const women = rating({ women: true, womenCleanliness: 2, womenComfort: 1 });
        const once = nextStats(OLD_STATS, null, rating());
        expect(once).not.toHaveProperty('womenCount');
        const twice = nextStats(once, null, women);
        expect(twice).toMatchObject({ count: 2, cleanlinessSum: 8, womenCount: 1, womenCleanlinessSum: 2, womenComfortSum: 1 });
        expect(criterionScore(normalizeStats(twice), 'cleanliness', true)).toEqual({ average: 2, count: 1 });
        expect(overallScore(normalizeStats(twice), true)).toEqual({ average: 1.5, count: 1 });
        expect(overallScore(normalizeStats(twice), false)).toEqual({ average: 3.5, count: 2 });
        expect(overallScore(normalizeStats(once), true)).toEqual({ average: 0, count: 0 });
        expect(nextStats(twice, women, rating())).toMatchObject({ count: 2, womenCount: 0, womenCleanlinessSum: 0, womenComfortSum: 0 });
    });

    it("stores the women's stars only as a pair and with a women's section", () => {
        const given = { women: true, womenCleanliness: 4, womenComfort: 5 };
        expect(ratingDocument(rating(given))).toMatchObject(given);
        expect(ratingDocument(rating({ ...given, women: false }))).not.toHaveProperty('womenCleanliness');
        expect(ratingDocument(rating({ ...given, womenComfort: null }))).not.toHaveProperty('womenCleanliness');
        expect(nextStats(OLD_STATS, null, rating({ ...given, women: false }))).not.toHaveProperty('womenCount');
    });

    it('takes a rating back out of the sums', () => {
        const once = nextStats(OLD_STATS, null, rating());
        const twice = nextStats(once, null, rating({ cleanliness: 2, towel: true }));
        expect(nextStats(twice, rating({ cleanliness: 2, towel: true }), null)).toEqual({ ...once, towelYes: 0, towelNo: 0 });
    });
});
