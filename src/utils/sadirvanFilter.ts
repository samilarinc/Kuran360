import { Feature, featureVerdict, overallAverage, SadirvanStats } from '@/utils/sadirvanStats';
import { matchesSearch } from '@/utils/searchFold';

/** The rating the "4+" filter asks for */
export const GOOD_RATING = 4;

export type SadirvanSort = 'distance' | 'rating';

export interface SadirvanFilter {
    query: string;
    /** The şadırvan must have every one of these */
    features: Feature[];
    goodRating: boolean;
}

export const NO_FILTER: SadirvanFilter = { query: '', features: [], goodRating: false };

export const isFiltering = (filter: SadirvanFilter) => !!filter.query.trim() || filter.features.length > 0 || filter.goodRating;

interface Listed {
    name: string;
    mosque: { name: string } | null;
    stats: SadirvanStats;
    /** null while the user's position isn't known */
    distanceM: number | null;
}

export const filterSadirvans = <T extends Listed>(items: T[], filter: SadirvanFilter): T[] =>
    items.filter(item =>
        (!filter.goodRating || (item.stats.count > 0 && overallAverage(item.stats) >= GOOD_RATING))
        && filter.features.every(feature => featureVerdict(item.stats, feature) === true)
        && matchesSearch(filter.query, [item.name, item.mosque?.name ?? '']));

const byDistance = (a: Listed, b: Listed) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity) || 0;
const score = (item: Listed) => (item.stats.count > 0 ? overallAverage(item.stats) : -1);

/** Nearest first, or best rated first with the nearer one ahead on a tie; without a position, by name */
export const sortSadirvans = <T extends Listed>(items: T[], sort: SadirvanSort): T[] =>
    [...items].sort((a, b) =>
        (sort === 'rating' ? score(b) - score(a) : 0) || byDistance(a, b) || a.name.localeCompare(b.name, 'tr'));
