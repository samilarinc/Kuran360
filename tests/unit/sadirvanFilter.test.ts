import { filterSadirvans, NO_FILTER, sortSadirvans } from '@/utils/sadirvanFilter';
import { EMPTY_STATS, SadirvanStats } from '@/utils/sadirvanStats';

const item = (name: string, distanceM: number | null, stats: Partial<SadirvanStats> = {}, mosque: string | null = null) =>
    ({ name, distanceM, mosque: mosque ? { name: mosque } : null, stats: { ...EMPTY_STATS, ...stats } });
const names = (items: { name: string }[]) => items.map(i => i.name);

const good = item('Çarşı', 500_000, { count: 1, cleanlinessSum: 5, comfortSum: 4, hotWaterYes: 1, womenYes: 1 });
const poor = item('Meydan', 200, { count: 1, cleanlinessSum: 2, comfortSum: 3, hotWaterYes: 1, womenNo: 1 }, 'Işık Camii');
const unrated = item('Avlu', 900);
const all = [good, poor, unrated];

describe('filterSadirvans', () => {
    it('keeps everything without a filter, however far', () => {
        expect(filterSadirvans(all, NO_FILTER)).toEqual(all);
    });

    it('asks for every chosen feature', () => {
        expect(names(filterSadirvans(all, { ...NO_FILTER, features: ['hotWater'] }))).toEqual(['Çarşı', 'Meydan']);
        expect(names(filterSadirvans(all, { ...NO_FILTER, features: ['hotWater', 'women'] }))).toEqual(['Çarşı']);
    });

    it('leaves out unrated ones when a good rating is asked for', () => {
        expect(names(filterSadirvans(all, { ...NO_FILTER, goodRating: true }))).toEqual(['Çarşı']);
    });

    it('finds names and mosques typed without Turkish letters', () => {
        expect(names(filterSadirvans(all, { ...NO_FILTER, query: 'carsi' }))).toEqual(['Çarşı']);
        expect(names(filterSadirvans(all, { ...NO_FILTER, query: ' isik  cami ' }))).toEqual(['Meydan']);
    });
});

describe('sortSadirvans', () => {
    it('sorts by distance, or by rating with unrated ones last', () => {
        expect(names(sortSadirvans(all, 'distance'))).toEqual(['Meydan', 'Avlu', 'Çarşı']);
        expect(names(sortSadirvans(all, 'rating'))).toEqual(['Çarşı', 'Meydan', 'Avlu']);
    });

    it("goes by the women's section's score when asked", () => {
        const stats = { womenCount: 1, womenCleanlinessSum: 5, womenComfortSum: 5, womenYes: 1 };
        const items = [good, item('Han', 50, { count: 1, cleanlinessSum: 1, comfortSum: 1, ...stats })];
        expect(names(sortSadirvans(items, 'rating', true))).toEqual(['Han', 'Çarşı']);
        expect(names(filterSadirvans(items, { ...NO_FILTER, features: ['women'], goodRating: true }))).toEqual(['Han']);
    });

    it('falls back to the name without a position', () => {
        const unknown = all.map(i => ({ ...i, distanceM: null }));
        expect(names(sortSadirvans(unknown, 'distance'))).toEqual(['Avlu', 'Çarşı', 'Meydan']);
    });
});
