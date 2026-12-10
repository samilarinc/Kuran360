jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock('@/services/kazaTracker', () => ({ loadKaza: jest.fn(), saveKazaCounts: jest.fn() }));

import { answerFast, fastQuestionDay, nextFastMark, planProgress, seasonFor, zakatFor, NISAB_GOLD_GRAMS } from '@/services/threeMonths';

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

describe('fasting question', () => {
    // 11 December 2026 is 1 Recep 1448; 10 February 2027 falls in Ramazan
    const recep = new Date(2026, 11, 11, 20, 0);
    const ramadan = new Date(2027, 1, 10, 20, 0);
    const empty = { fasts: {}, plans: {} };
    const off = { fastingMode: false, ramadanAlerts: false };

    it('asks about today after iftar in fasting mode, and about yesterday before it', () => {
        const prefs = { ...off, fastingMode: true };
        expect(fastQuestionDay(recep, '16:40', empty, prefs)?.getDate()).toBe(11);
        expect(fastQuestionDay(new Date(2026, 11, 11, 12, 0), '16:40', empty, prefs)?.getDate()).toBe(10);
        // Without the day's times only yesterday can be asked
        expect(fastQuestionDay(recep, undefined, empty, prefs)?.getDate()).toBe(10);
    });

    it('stays quiet once the day is marked or answered, and on days that are not fasting days', () => {
        const prefs = { ...off, fastingMode: true };
        expect(fastQuestionDay(recep, '16:40', { ...empty, fasts: { '2026-12-11': 'fasted' } }, prefs)).toBeNull();
        expect(fastQuestionDay(recep, '16:40', { ...empty, answered: ['2026-12-11'] }, prefs)).toBeNull();
        expect(fastQuestionDay(recep, '16:40', empty, off)).toBeNull();
        expect(fastQuestionDay(new Date(2026, 6, 1, 21, 0), '20:30', empty, { ...off, ramadanAlerts: true })).toBeNull();
    });

    it('asks through the three months while their calendar asks, and in Ramadan with its alerts', () => {
        expect(fastQuestionDay(recep, '16:40', { ...empty, askFasts: true }, off)?.getDate()).toBe(11);
        expect(fastQuestionDay(ramadan, '18:30', empty, { ...off, ramadanAlerts: true })?.getDate()).toBe(10);
        expect(fastQuestionDay(ramadan, '18:30', { ...empty, askFasts: true }, off)?.getDate()).toBe(10);
    });
});

describe('answerFast', () => {
    const empty = { fasts: {}, plans: {} };

    it('marks a missed Ramazan day (owed) but leaves a voluntary day unmarked, remembering both as answered', () => {
        const ramadanDay = new Date(2027, 1, 10);
        const missed = answerFast(empty, ramadanDay, false, ramadanDay);
        expect(missed.after).toBe('missed');
        expect(missed.state.fasts['2027-02-10']).toBe('missed');
        expect(missed.state.answered).toEqual(['2027-02-10']);

        const recepDay = new Date(2026, 11, 11);
        const skipped = answerFast({ ...empty, fasts: { '2026-12-11': 'fasted' } }, recepDay, false, recepDay);
        expect(skipped.before).toBe('fasted');
        expect(skipped.after).toBeUndefined();
        expect(skipped.state.fasts['2026-12-11']).toBeUndefined();
        expect(answerFast(empty, recepDay, true, recepDay).state.fasts['2026-12-11']).toBe('fasted');
    });

    it('forgets old answers', () => {
        const day = new Date(2026, 11, 11);
        const state = { ...empty, answered: ['2026-10-01', '2026-12-10'] };
        expect(answerFast(state, day, true, day).state.answered).toEqual(['2026-12-10', '2026-12-11']);
    });
});
