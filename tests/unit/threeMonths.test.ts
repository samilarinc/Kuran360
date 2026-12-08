jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock('@/services/kazaTracker', () => ({ loadKaza: jest.fn(), saveKazaCounts: jest.fn() }));

import { nextFastMark, planProgress, seasonFor, zakatFor, NISAB_GOLD_GRAMS } from '@/services/threeMonths';

describe('seasonFor', () => {
    it('is in Recep in late December 2026 and out of season in summer', () => {
        const season = seasonFor(new Date(2026, 11, 25));
        expect(season?.phase).toBe('season');
        expect(season?.month).toBe(7);
        expect(season?.kandils.map(k => k.id)).toEqual(['regaib', 'miraj', 'berat', 'qadr']);
        expect(seasonFor(new Date(2026, 6, 1))).toBeNull();
    });

    it('announces the season shortly before Recep', () => {
        const season = seasonFor(new Date(2026, 11, 1));
        expect(season?.phase).toBe('soon');
        expect(season?.daysToStart).toBeGreaterThan(0);
    });
});

describe('planProgress', () => {
    it('spreads the mushaf evenly up to the Kadir evening', () => {
        const kadir = new Date(2027, 2, 4);
        const start = { startedAt: '2027-01-01' };
        const p = planProgress(start, 1, kadir, new Date(2027, 0, 1));
        expect(p.targetPage).toBeGreaterThan(1);
        expect(p.ahead).toBeLessThan(0);
        expect(planProgress(start, 604, kadir, new Date(2027, 2, 4)).done).toBe(true);
        expect(planProgress(start, 604, kadir, new Date(2027, 2, 4)).targetPage).toBe(604);
    });
});

describe('nextFastMark', () => {
    it('cycles a Ramazan day through missed, a voluntary day only on and off', () => {
        expect(nextFastMark(undefined, true)).toBe('fasted');
        expect(nextFastMark('fasted', true)).toBe('missed');
        expect(nextFastMark('missed', true)).toBeUndefined();
        expect(nextFastMark('fasted', false)).toBeUndefined();
    });
});

describe('zakatFor', () => {
    it('is a fortieth of net wealth at or above the gold nisab', () => {
        const below = zakatFor({ cash: 1000, goldGrams: 0, goldPrice: 3000, other: 0, debts: 0 });
        expect(below.due).toBe(false);
        const above = zakatFor({ cash: 400_000, goldGrams: 10, goldPrice: 3000, other: 0, debts: 30_000 });
        expect(above.nisab).toBeCloseTo(NISAB_GOLD_GRAMS * 3000);
        expect(above.amount).toBeCloseTo(400_000 / 40);
    });
});

describe('zakat rate', () => {
    it('never goes under a fortieth', () => {
        const input = { cash: 400_000, goldGrams: 0, goldPrice: 3000, other: 0, debts: 0 };
        expect(zakatFor(input, 0.01).amount).toBeCloseTo(10_000);
        expect(zakatFor(input, 0.05).amount).toBeCloseTo(20_000);
    });
});
