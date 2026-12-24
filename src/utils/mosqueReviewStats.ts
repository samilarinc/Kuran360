/**
 * Pure arithmetic of mosque reviews: the running sums a mosque carries and how a rating moves them.
 * Every star criterion is optional (not everyone has heard a mosque's vaaz), so each one keeps its own count.
 * firestore.rules checks the same arithmetic, so keep the two in step.
 */

export const MOSQUE_STAR_CRITERIA = ['khutbah', 'sermon', 'recitation', 'cleanliness'] as const;
export const MOSQUE_FEATURES = ['women', 'wudu', 'parking', 'accessible'] as const;
export type MosqueStarCriterion = typeof MOSQUE_STAR_CRITERIA[number];
export type MosqueFeature = typeof MOSQUE_FEATURES[number];

/** Longest comment, as firestore.rules allows */
export const MAX_COMMENT_LENGTH = 300;

/** A star left at 0 is not rated; a feature left null is unknown */
export type MosqueRating = Record<MosqueStarCriterion, number> & Record<MosqueFeature, boolean | null>;

export type MosqueStats = { count: number }
    & Record<`${MosqueStarCriterion}Sum` | `${MosqueStarCriterion}Count`, number>
    & Record<`${MosqueFeature}Yes` | `${MosqueFeature}No`, number>;

export const EMPTY_MOSQUE_RATING: MosqueRating = {
    khutbah: 0, sermon: 0, recitation: 0, cleanliness: 0, women: null, wudu: null, parking: null, accessible: null,
};

export const EMPTY_MOSQUE_STATS: MosqueStats = (() => {
    const stats: Record<string, number> = { count: 0 };
    for (const c of MOSQUE_STAR_CRITERIA) {
        stats[`${c}Sum`] = 0;
        stats[`${c}Count`] = 0;
    }
    for (const f of MOSQUE_FEATURES) {
        stats[`${f}Yes`] = 0;
        stats[`${f}No`] = 0;
    }
    return stats as MosqueStats;
})();

/** A stored stats map with every sum present */
export const normalizeMosqueStats = (stats: Partial<MosqueStats> | undefined | null): MosqueStats => ({ ...EMPTY_MOSQUE_STATS, ...stats });

/** A rating can be saved once at least one criterion has stars */
export const isRatingComplete = (rating: MosqueRating) => MOSQUE_STAR_CRITERIA.some(c => rating[c] >= 1);

/** Average of a star criterion over those who rated it, 0 when nobody did */
export const criterionAverage = (stats: MosqueStats, criterion: MosqueStarCriterion) => {
    const count = stats[`${criterion}Count`];
    return count ? stats[`${criterion}Sum`] / count : 0;
};

/** Mean of the criteria anyone rated, 0 when none */
export const mosqueOverallAverage = (stats: MosqueStats) => {
    const rated = MOSQUE_STAR_CRITERIA.filter(c => stats[`${c}Count`] > 0);
    return rated.length ? rated.reduce((sum, c) => sum + criterionAverage(stats, c), 0) / rated.length : 0;
};

/** What most raters said about a feature; null while nobody answered or the answers tie */
export const mosqueFeatureVerdict = (stats: MosqueStats, feature: MosqueFeature): boolean | null => {
    const yes = stats[`${feature}Yes`];
    const no = stats[`${feature}No`];
    return yes === no ? null : yes > no;
};

type StoredRating = Partial<Record<keyof MosqueRating, any>>;

const stars = (value: unknown) => (typeof value === 'number' && value >= 1 ? value : 0);
const rated = (value: unknown) => (stars(value) ? 1 : 0);
const yes = (value: unknown) => (value === true ? 1 : 0);
const no = (value: unknown) => (value === false ? 1 : 0);

/** The stats after the user's rating replaces their previous one (null when they had none); a null rating takes theirs back */
export const nextMosqueStats = (stored: Partial<MosqueStats> | undefined | null, old: StoredRating | null, rating: MosqueRating | null): MosqueStats => {
    const stats = normalizeMosqueStats(stored);
    const next: MosqueStats = { ...stats, count: stats.count + (rating ? 1 : 0) - (old ? 1 : 0) };
    for (const c of MOSQUE_STAR_CRITERIA) {
        next[`${c}Sum`] = stats[`${c}Sum`] + stars(rating?.[c]) - stars(old?.[c]);
        next[`${c}Count`] = stats[`${c}Count`] + rated(rating?.[c]) - rated(old?.[c]);
    }
    for (const f of MOSQUE_FEATURES) {
        next[`${f}Yes`] = stats[`${f}Yes`] + yes(rating?.[f]) - yes(old?.[f]);
        next[`${f}No`] = stats[`${f}No`] + no(rating?.[f]) - no(old?.[f]);
    }
    return next;
};

/** The rating as stored: unrated stars as null, so the document always carries every key */
export const mosqueRatingDocument = (rating: MosqueRating): Record<keyof MosqueRating, number | boolean | null> => {
    const stored: Record<string, number | boolean | null> = {};
    for (const c of MOSQUE_STAR_CRITERIA) stored[c] = rating[c] >= 1 ? Math.min(5, Math.round(rating[c])) : null;
    for (const f of MOSQUE_FEATURES) stored[f] = rating[f];
    return stored as Record<keyof MosqueRating, number | boolean | null>;
};

/** A stored rating read back: null stars as 0 */
export const mosqueRatingFromDocument = (data: StoredRating): MosqueRating => {
    const rating = { ...EMPTY_MOSQUE_RATING };
    for (const c of MOSQUE_STAR_CRITERIA) rating[c] = stars(data[c]);
    for (const f of MOSQUE_FEATURES) rating[f] = typeof data[f] === 'boolean' ? data[f] : null;
    return rating;
};

/** Firestore document id of a mosque from its OpenStreetMap id: "node/123" → "node_123" (ids can't hold a slash) */
export const mosqueDocId = (osmId: string) => osmId.replace('/', '_');

/** The OpenStreetMap id back from a document id; null when it isn't one */
export const osmIdFromDocId = (id: string) => (/^(node|way|relation)_\d{1,20}$/.test(id) ? id.replace('_', '/') : null);
