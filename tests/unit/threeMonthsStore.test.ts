const mockStore = new Map<string, string>();
let mockReadError: Error | null = null;
let mockSaveError: Error | null = null;
const mockUpdateKaza = jest.fn(async (_change: (counts: { oruc: number }) => { oruc: number }) => { });

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockReadError) throw mockReadError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockSaveError) throw mockSaveError;
        mockStore.set(key, value);
    },
}));
jest.mock('@/services/kazaTracker', () => ({ updateKaza: (change: (counts: { oruc: number }) => { oruc: number }) => mockUpdateKaza(change) }));

import {
    countFasts, dateKey, fetchGoldPrice, loadThreeMonths, monthDays, nextKandil, planDeadline, planProgress,
    saveThreeMonths, saveThreeMonthsOrThrow, seasonFor, syncKazaFast, withFastMark,
} from '@/services/threeMonths';
import { onFastingKazaWrite } from '@/services/fastingKazaSignal';

const empty = { fasts: {}, plans: {} };
// A day in Recep 1448
const RECEP = new Date(2026, 11, 20);

beforeEach(() => {
    mockStore.clear();
    mockReadError = null;
    mockSaveError = null;
    mockUpdateKaza.mockClear();
});
afterEach(() => {
    jest.restoreAllMocks();
    onFastingKazaWrite(null);
});

describe('the saved log', () => {
    it('is empty before anything is saved or when it cannot be read', async () => {
        expect(await loadThreeMonths()).toEqual(empty);
        mockStore.set('threeMonths.v1', '{broken');
        expect(await loadThreeMonths()).toEqual(empty);
        mockReadError = new Error('locked');
        expect(await loadThreeMonths()).toEqual(empty);
    });

    it('is read back and tells the account sync', async () => {
        const sync = jest.fn();
        onFastingKazaWrite(sync);
        await saveThreeMonths({ ...empty, askFasts: true });
        expect(await loadThreeMonths()).toEqual({ ...empty, askFasts: true });
        expect(sync).toHaveBeenCalledTimes(1);
    });

    it('a failed save is silent unless the caller has to know', async () => {
        const sync = jest.fn();
        onFastingKazaWrite(sync);
        mockSaveError = new Error('disk full');
        await expect(saveThreeMonths(empty)).resolves.toBeUndefined();
        await expect(saveThreeMonthsOrThrow(empty)).rejects.toThrow('disk full');
        expect(sync).not.toHaveBeenCalled();
    });

    it('records when a mark changed, a cleared one too', () => {
        const marked = withFastMark(empty, '2026-12-20', 'fasted', 10).state;
        expect(marked.edited).toEqual({ '2026-12-20': 10 });
        expect(withFastMark(marked, '2026-12-20', 'fasted', 20).state.edited).toEqual({ '2026-12-20': 10 });
        const cleared = withFastMark(marked, '2026-12-20', undefined, 30).state;
        expect(cleared).toMatchObject({ fasts: {}, edited: { '2026-12-20': 30 } });
    });
});

it.each([
    ['becomes missed', 'fasted', 'missed', 3, 4],
    ['stops being missed', 'missed', undefined, 3, 2],
    ['never goes below zero', 'missed', 'fasted', 0, 0],
] as const)('the owed fasts when a day %s', async (_name, before, after, owed, next) => {
    await syncKazaFast(before, after);
    expect(mockUpdateKaza.mock.calls[0][0]({ oruc: owed })).toEqual({ oruc: next });
});

it('the owed fasts stay when a day was not missed before or after', async () => {
    await syncKazaFast(undefined, 'fasted');
    await syncKazaFast('missed', 'missed');
    expect(mockUpdateKaza).not.toHaveBeenCalled();
});

describe('the season', () => {
    it('ends with the first day of the bayram', () => {
        const { fitr } = seasonFor(RECEP)!;
        expect(seasonFor(fitr)).toMatchObject({ phase: 'bayram', month: 10, day: 1 });
        expect(seasonFor(new Date(fitr.getFullYear(), fitr.getMonth(), fitr.getDate() + 1))).toBeNull();
    });

    it('lists the days of its months back to back', () => {
        const season = seasonFor(RECEP)!;
        const days = ([7, 8, 9] as const).flatMap(month => monthDays(season.hijriYear, month));
        expect(days[0]).toEqual(season.recepStart);
        expect(new Set(days.map(dateKey)).size).toBe(days.length);
        const after = days[days.length - 1];
        expect(new Date(after.getFullYear(), after.getMonth(), after.getDate() + 1)).toEqual(season.fitr);
    });

    it('lets the reading plan end by the Kadir evening or with Ramazan', () => {
        const season = seasonFor(RECEP)!;
        expect(planDeadline(season)).toEqual(season.kandils.find(k => k.id === 'qadr')!.startDate);
        const last = planDeadline(season, 'ramadanEnd')!;
        expect(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)).toEqual(season.fitr);
    });

    it('finds the next coming of a night, in this Hijri year or the next', () => {
        const qadr = seasonFor(RECEP)!.kandils.find(k => k.id === 'qadr')!;
        expect(nextKandil('qadr', qadr.startDate)).toMatchObject({ date: qadr.date, daysAway: 0 });
        const next = nextKandil('qadr', qadr.date)!;
        expect(next.daysAway).toBeGreaterThan(300);
    });
});

it('after the deadline everything left of the plan is due', () => {
    const progress = planProgress({ startedAt: '2027-01-01' }, 600, new Date(2027, 2, 4), new Date(2027, 2, 10));
    expect(progress).toEqual({ targetPage: 604, pagesPerDay: 4, daysLeft: 0, ahead: -4, done: false });
});

it('counts the marked days of one kind', () => {
    const days = [new Date(2026, 11, 11), new Date(2026, 11, 12), new Date(2026, 11, 13)];
    const fasts = { '2026-12-11': 'fasted', '2026-12-12': 'missed', '2026-12-13': 'fasted', '2026-12-14': 'fasted' } as const;
    expect(countFasts(fasts, days)).toBe(2);
    expect(countFasts(fasts, days, 'missed')).toBe(1);
});

describe('the gold price', () => {
    /** Each source by host; a missing one answers with an error */
    const serve = (answers: Record<string, unknown>) => jest.spyOn(globalThis, 'fetch').mockImplementation(async url => {
        const body = answers[new URL(String(url)).host];
        return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 500 });
    });

    it('is the gram price of the market data', async () => {
        const fetchMock = serve({ 'finans.truncgil.com': { GRA: { Buying: 3100.5 } } });
        expect(await fetchGoldPrice()).toBe(3100.5);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each([['fails', undefined], ['has no price', {}]])('is worked out from the world price when the market data %s', async (_name, market) => {
        serve({
            'finans.truncgil.com': market,
            'api.gold-api.com': { price: 3110.34768 },
            'open.er-api.com': { rates: { TRY: 40 } },
        });
        expect(await fetchGoldPrice()).toBeCloseTo(4000);
    });

    it.each([['both sources fail', {}], ['the rate is missing', { 'api.gold-api.com': { price: 3000 }, 'open.er-api.com': { rates: {} } }]])(
        'is unknown when %s', async (_name, answers) => {
            serve(answers);
            expect(await fetchGoldPrice()).toBeNull();
        });
});
