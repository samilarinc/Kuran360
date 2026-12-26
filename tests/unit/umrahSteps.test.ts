import tr from '../../src/locales/tr.json';
import en from '../../src/locales/en.json';
import type { UmrahProgress } from '@/services/umrahProgress';
import {
    beginUmrah,
    currentStep,
    discardUmrah,
    finishUmrah,
    hasUnfinishedCount,
    isStepDone,
    missingLaps,
    removeUmrah,
    UMRAH_PROGRESS_STEPS,
} from '@/utils/umrahSteps';

const KEY = '@umrah_progress';
const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
}));

const load = () => require('@/services/umrahProgress') as typeof import('@/services/umrahProgress');
const progress = (change: Partial<UmrahProgress> = {}): UmrahProgress => ({ tawafCount: 0, sayCount: 0, isIhram: false, ...change });
const inIhram = (change: Partial<UmrahProgress> = {}) => progress({ isIhram: true, ihramStartedAt: 1000, ...change });

beforeEach(() => {
    jest.resetModules();
    mockStore.clear();
});

describe('entering ihram', () => {
    it('starts a new umrah with empty counters', () => {
        const old = progress({ tawafCount: 7, sayCount: 7, tawafUncertain: true, talbiyahDone: true, prayerDone: true, history: [{ finishedAt: 5 }] });
        const begun = beginUmrah(old, 2000);
        expect(begun).toMatchObject({ isIhram: true, ihramStartedAt: 2000, tawafCount: 0, sayCount: 0, tawafUncertain: false, history: [{ finishedAt: 5 }] });
        expect(currentStep(begun)).toBe('talbiyah');
    });

    it('keeps the laps of someone who only now says so', () => {
        const begun = beginUmrah(progress({ tawafCount: 7 }), 2000, true);
        expect(begun).toMatchObject({ isIhram: true, ihramStartedAt: 2000, tawafCount: 7 });
        expect(currentStep(begun)).toBe('prayer');
    });

    it('changes nothing while already in ihram', () => {
        const current = inIhram({ tawafCount: 3 });
        expect(beginUmrah(current, 2000)).toBe(current);
    });

    it.each([
        [0, 0, false], [3, 0, true], [7, 0, true], [7, 4, true], [0, 2, true], [7, 7, false],
    ])('with tawaf %i and sa\'y %i on the counters, unfinished is %s', (tawafCount, sayCount, unfinished) => {
        expect(hasUnfinishedCount(progress({ tawafCount, sayCount }))).toBe(unfinished);
    });
});

describe('the current step', () => {
    it('moves on as steps are ticked and counters fill up', () => {
        expect(currentStep(inIhram())).toBe('talbiyah');
        expect(currentStep(inIhram({ talbiyahDone: true }))).toBe('tawaf');
        expect(currentStep(inIhram({ talbiyahDone: true, tawafCount: 6 }))).toBe('tawaf');
        expect(currentStep(inIhram({ talbiyahDone: true, tawafCount: 7 }))).toBe('prayer');
        expect(currentStep(inIhram({ talbiyahDone: true, tawafCount: 7, prayerDone: true }))).toBe('say');
        expect(currentStep(inIhram({ talbiyahDone: true, tawafCount: 7, prayerDone: true, sayCount: 7 }))).toBe('haircut');
    });

    it('passes over an unticked step once a later one has begun, without calling it done', () => {
        const walking = inIhram({ tawafCount: 1 });
        expect(currentStep(walking)).toBe('tawaf');
        expect(isStepDone(walking, 'talbiyah')).toBe(false);
        const saying = inIhram({ tawafCount: 7, sayCount: 1 });
        expect(currentStep(saying)).toBe('say');
        expect(isStepDone(saying, 'prayer')).toBe(false);
    });

    it('goes back to tawaf when a lap is taken off, or was never counted', () => {
        expect(currentStep(inIhram({ tawafCount: 6, sayCount: 7 }))).toBe('tawaf');
    });
});

describe('leaving ihram', () => {
    it('is refused while laps are missing, and says which', () => {
        const early = inIhram({ tawafCount: 7, sayCount: 3 });
        expect(missingLaps(early)).toEqual(['say']);
        expect(missingLaps(inIhram())).toEqual(['tawaf', 'say']);
        expect(finishUmrah(early, 9000)).toBe(early);
    });

    it('is not held back by the tawaf prayer', () => {
        expect(finishUmrah(inIhram({ tawafCount: 7, sayCount: 7 }), 9000).isIhram).toBe(false);
    });

    it('keeps the umrah with its dates, newest first, and only once', () => {
        const done = finishUmrah(inIhram({ tawafCount: 7, sayCount: 7, prayerDone: true, history: [{ startedAt: 1, finishedAt: 2 }] }), 9000);
        expect(done).toMatchObject({ isIhram: false, tawafCount: 0, sayCount: 0, prayerDone: false });
        expect(done.history).toEqual([{ startedAt: 1000, finishedAt: 9000 }, { startedAt: 1, finishedAt: 2 }]);
        expect(finishUmrah(done, 9001)).toBe(done);
    });

    it('is always possible without saving', () => {
        const left = discardUmrah(inIhram({ tawafCount: 2, history: [{ finishedAt: 2 }] }));
        expect(left).toMatchObject({ isIhram: false, tawafCount: 0, history: [{ finishedAt: 2 }] });
    });

    it('deletes one umrah from the history', () => {
        const list = progress({ history: [{ finishedAt: 3 }, { finishedAt: 2 }] });
        expect(removeUmrah(list, 3).history).toEqual([{ finishedAt: 2 }]);
        expect(removeUmrah(progress(), 3).history).toBeUndefined();
    });
});

describe('stored progress', () => {
    it('loads what older versions stored', async () => {
        mockStore.set(KEY, JSON.stringify({ tawafCount: 7, sayCount: 7, isIhram: true }));
        const { loadUmrahProgress, updateUmrahProgress } = load();
        const old = await loadUmrahProgress();
        expect(old).toEqual({ tawafCount: 7, sayCount: 7, isIhram: true });
        expect(currentStep(old)).toBe('haircut');
        await updateUmrahProgress(current => finishUmrah(current, 9000));
        expect(JSON.parse(mockStore.get(KEY)!)).toMatchObject({ isIhram: false, history: [{ finishedAt: 9000 }] });
    });

    it('unticks the tawaf prayer when the tawaf starts over', async () => {
        mockStore.set(KEY, JSON.stringify(inIhram({ tawafCount: 7, prayerDone: true })));
        const { updateUmrahProgress } = load();
        expect((await updateUmrahProgress(current => ({ ...current, tawafCount: 6 }))).prayerDone).toBe(true);
        expect((await updateUmrahProgress(current => ({ ...current, tawafCount: 0 }))).prayerDone).toBe(false);
    });

    it('keeps every change made at once', async () => {
        mockStore.set(KEY, JSON.stringify(inIhram({ tawafCount: 7, sayCount: 5 })));
        const { updateUmrahProgress, loadUmrahProgress } = load();
        const walk = (current: UmrahProgress) => ({ ...current, sayCount: current.sayCount + 1 });
        await Promise.all([updateUmrahProgress(walk), updateUmrahProgress(walk), updateUmrahProgress(current => finishUmrah(current, 9000))]);
        expect((await loadUmrahProgress()).history).toEqual([{ startedAt: 1000, finishedAt: 9000 }]);
    });
});

it.each([['tr', tr], ['en', en]] as const)('%s names every step', (_, locale) => {
    expect(Object.keys(locale.umrahProgressScreen.ihram.steps)).toEqual([...UMRAH_PROGRESS_STEPS]);
});
