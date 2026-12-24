/**
 * Pure arithmetic of şadırvan ratings: the running sums a şadırvan carries and how a rating moves them.
 * firestore.rules checks the same arithmetic, so keep the two in step.
 */

export const STAR_CRITERIA = ['cleanliness', 'comfort'] as const;
export const FEATURES = ['hotWater', 'women', 'indoor', 'towel'] as const;
export type StarCriterion = typeof STAR_CRITERIA[number];
export type Feature = typeof FEATURES[number];

/**
 * Features added after şadırvans already existed. Their sums are absent on older documents (read as 0), and old
 * app versions neither send them nor know the keys, so they are written only once they hold an answer.
 */
const OPTIONAL_FEATURES: readonly Feature[] = ['towel'];

export interface SadirvanStats {
    count: number;
    cleanlinessSum: number;
    comfortSum: number;
    hotWaterYes: number;
    hotWaterNo: number;
    womenYes: number;
    womenNo: number;
    indoorYes: number;
    indoorNo: number;
    towelYes: number;
    towelNo: number;
}

export interface SadirvanRating {
    cleanliness: number;
    comfort: number;
    hotWater: boolean | null;
    women: boolean | null;
    indoor: boolean | null;
    towel: boolean | null;
}

export const EMPTY_STATS: SadirvanStats = {
    count: 0, cleanlinessSum: 0, comfortSum: 0, hotWaterYes: 0, hotWaterNo: 0, womenYes: 0, womenNo: 0, indoorYes: 0, indoorNo: 0,
    towelYes: 0, towelNo: 0,
};

/** The stats a new şadırvan starts with: without the optional features, the map every app version and rule set accepts */
export const initialStats = (): Partial<SadirvanStats> => {
    const stats: Partial<SadirvanStats> = { ...EMPTY_STATS };
    for (const feature of OPTIONAL_FEATURES) {
        delete stats[`${feature}Yes`];
        delete stats[`${feature}No`];
    }
    return stats;
};

/** A stored stats map with every sum present; missing ones (older documents) count as 0 */
export const normalizeStats = (stats: Partial<SadirvanStats> | undefined | null): SadirvanStats => ({ ...EMPTY_STATS, ...stats });

/** Average of a star criterion, 0 when nobody rated */
export const average = (stats: SadirvanStats, criterion: StarCriterion) =>
    stats.count ? stats[`${criterion}Sum`] / stats.count : 0;

export const overallAverage = (stats: SadirvanStats) =>
    STAR_CRITERIA.reduce((sum, c) => sum + average(stats, c), 0) / STAR_CRITERIA.length;

/** What most raters said about a feature; null while nobody answered or the answers tie */
export const featureVerdict = (stats: SadirvanStats, feature: Feature): boolean | null => {
    const yes = stats[`${feature}Yes`] ?? 0;
    const no = stats[`${feature}No`] ?? 0;
    return yes === no ? null : yes > no;
};

const yes = (value: boolean | null | undefined) => (value === true ? 1 : 0);
const no = (value: boolean | null | undefined) => (value === false ? 1 : 0);

type StoredRating = Partial<Record<keyof SadirvanRating, any>>;

/**
 * The stats after the user's rating replaces their previous one (null when they had none); a null rating takes theirs back.
 * stored is the map as read; optional features stay absent while they were absent and still hold no answer.
 */
export const nextStats = (stored: Partial<SadirvanStats> | undefined | null, old: StoredRating | null, rating: SadirvanRating | null): Partial<SadirvanStats> => {
    const stats = normalizeStats(stored);
    const next: Partial<SadirvanStats> = {
        ...stats,
        count: stats.count + (rating ? 1 : 0) - (old ? 1 : 0),
        cleanlinessSum: stats.cleanlinessSum + (rating?.cleanliness ?? 0) - (old?.cleanliness ?? 0),
        comfortSum: stats.comfortSum + (rating?.comfort ?? 0) - (old?.comfort ?? 0),
    };
    for (const feature of FEATURES) {
        const yesKey = `${feature}Yes` as const;
        const noKey = `${feature}No` as const;
        next[yesKey] = stats[yesKey] + yes(rating?.[feature]) - yes(old?.[feature]);
        next[noKey] = stats[noKey] + no(rating?.[feature]) - no(old?.[feature]);
        const wasAbsent = !stored || !(yesKey in stored || noKey in stored);
        if (OPTIONAL_FEATURES.includes(feature) && wasAbsent && next[yesKey] === 0 && next[noKey] === 0) {
            delete next[yesKey];
            delete next[noKey];
        }
    }
    return next;
};

/** The rating as stored: an optional feature left unanswered is omitted, which every app version and rule set accepts */
export const ratingDocument = (rating: SadirvanRating): Partial<SadirvanRating> => {
    const stored: Partial<SadirvanRating> = { ...rating };
    for (const feature of OPTIONAL_FEATURES) {
        if (stored[feature] == null) delete stored[feature];
    }
    return stored;
};
