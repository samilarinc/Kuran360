import { SIYER_EVENTS, SIYER_PERIODS, SIYER_PLACES } from '../../src/data/siyer';

/** Verses in each surah, in mushaf order */
const VERSE_COUNTS = [
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77,
    227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55,
    78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36,
    25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

const firstYear = (year: string) => Number(year.split('–')[0]);

describe('Siyer timeline', () => {
    it('has unique ids and known places', () => {
        const ids = SIYER_EVENTS.map(event => event.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const event of SIYER_EVENTS) {
            expect(SIYER_PLACES[event.at]).toBeDefined();
            for (const stop of event.route ?? []) expect(SIYER_PLACES[stop]).toBeDefined();
        }
    });

    // The journey and the previous/next buttons walk the array, while the timelines group it by period
    it('keeps each period together, in order', () => {
        const order = SIYER_EVENTS.map(event => SIYER_PERIODS.indexOf(event.period));
        expect(order.every(index => index >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it('runs in chronological order', () => {
        let year = -Infinity;
        let hijriYear = -Infinity;
        for (const event of SIYER_EVENTS) {
            if (event.year) {
                expect([event.id, firstYear(event.year)]).toEqual([event.id, Math.max(year, firstYear(event.year))]);
                year = firstYear(event.year);
            }
            if (event.hijriYear) {
                expect([event.id, event.hijriYear]).toEqual([event.id, Math.max(hijriYear, event.hijriYear)]);
                hijriYear = event.hijriYear;
            }
        }
    });

    it('points to real verses', () => {
        expect(VERSE_COUNTS.reduce((sum, count) => sum + count, 0)).toBe(6236);
        for (const event of SIYER_EVENTS) {
            for (const { surah, verse, to } of event.verses ?? []) {
                expect(surah).toBeGreaterThanOrEqual(1);
                expect(surah).toBeLessThanOrEqual(114);
                expect(verse).toBeGreaterThanOrEqual(1);
                expect(to ?? verse).toBeGreaterThanOrEqual(verse);
                expect([event.id, to ?? verse]).toEqual([event.id, Math.min(to ?? verse, VERSE_COUNTS[surah - 1])]);
            }
        }
    });

    it('has a Hijri day only with its month', () => {
        for (const event of SIYER_EVENTS) {
            if (event.hijriDay) expect(event.hijriMonth).toBeDefined();
        }
    });
});
