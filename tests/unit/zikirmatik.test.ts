import type { DhikrPreset } from '@/data/dhikrPresets';
import type { DhikrAudio } from '@/data/dhikrAudio';

const mockStore = new Map<string, string>();
let mockError: Error | null = null;

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => {
        if (mockError) throw mockError;
        return mockStore.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
        if (mockError) throw mockError;
        mockStore.set(key, value);
    },
}));

import {
    advance, clampProgress, CUSTOM_PREFIX, EMPTY_PROGRESS, EMPTY_STATE, getProgressFraction, loadState, previous,
    progressAtTime, reset, resolvePreset, saveState, tap, timeAtProgress, undo,
} from '@/services/zikirmatik';

/** A read step, then two counted ones */
const preset: DhikrPreset = { id: 'p', steps: [{ id: 'read' }, { id: 'three', count: 3 }, { id: 'two', count: 2 }] };
const at = (step: number, count: number, done = false) => ({ step, count, done });

beforeEach(() => {
    mockStore.clear();
    mockError = null;
});

describe('the saved counter', () => {
    it('is read back, with defaults for what older versions did not save', async () => {
        expect(await loadState()).toEqual(EMPTY_STATE);
        await saveState({ ...EMPTY_STATE, activeId: 'tevhid100', audioRate: 1.5 });
        expect(await loadState()).toMatchObject({ activeId: 'tevhid100', audioRate: 1.5 });
        mockStore.set('zikirmatik.v1', JSON.stringify({ activeId: 'x' }));
        expect(await loadState()).toEqual({ ...EMPTY_STATE, activeId: 'x' });
    });

    it('a storage that fails gives an empty counter and no error', async () => {
        mockError = new Error('locked');
        expect(await loadState()).toEqual(EMPTY_STATE);
        await expect(saveState(EMPTY_STATE)).resolves.toBeUndefined();
    });
});

describe('finding a dhikr', () => {
    const state = {
        ...EMPTY_STATE,
        custom: [{ id: '1', text: 'kendi zikrim', target: 7 }, { id: '2', text: 'ذكر', target: 9 }],
    };

    it('builds an own one in the script it was written in', () => {
        expect(resolvePreset(`${CUSTOM_PREFIX}1`, state)!.steps).toEqual([{ id: 'custom:1', transliteration: 'kendi zikrim', count: 7 }]);
        expect(resolvePreset(`${CUSTOM_PREFIX}2`, state)!.steps).toEqual([{ id: 'custom:2', arabic: 'ذكر', count: 9 }]);
        expect(resolvePreset(`${CUSTOM_PREFIX}1`, { ...state, targets: { 'custom:1': 40 } })!.steps[0].count).toBe(40);
        expect(resolvePreset(`${CUSTOM_PREFIX}3`, state)).toBeNull();
        expect(resolvePreset('gone', state)).toBeNull();
    });

    it('changes the target only of the built-in ones that allow it', () => {
        const targets = { tevhid100: 10, postPrayer: 10 };
        expect(resolvePreset('tevhid100', { ...EMPTY_STATE, targets })!.steps[0].count).toBe(10);
        expect(resolvePreset('tevhid100', EMPTY_STATE)!.steps[0].count).toBe(100);
        expect(resolvePreset('postPrayer', { ...EMPTY_STATE, targets })!.steps[0].count).toBe(33);
    });
});

describe('counting through the steps', () => {
    it('moves to the next step at the target and finishes after the last', () => {
        expect(tap(preset, at(1, 1))).toEqual({ progress: at(1, 2), reachedTarget: false });
        expect(tap(preset, at(1, 2))).toEqual({ progress: at(2, 0), reachedTarget: true });
        expect(tap(preset, at(2, 1))).toEqual({ progress: at(2, 2, true), reachedTarget: true });
        expect(tap(preset, at(2, 2, true))).toEqual({ progress: at(2, 2, true), reachedTarget: false });
        // A read step takes no taps and is passed with "next"
        expect(tap(preset, at(0, 0)).progress).toEqual(at(0, 0));
        expect(advance(preset, at(0, 0))).toEqual(at(1, 0));
    });

    it.each([
        [at(0, 0), 0],
        [at(1, 0), 1 / 6],
        [at(2, 1), 5 / 6],
        [at(2, 2, true), 1],
    ])('shows the share done at %j', (progress, share) => {
        expect(getProgressFraction(preset, progress)).toBeCloseTo(share);
    });

    it('takes back a tap, also the finishing one', () => {
        expect(undo(preset, at(2, 2, true))).toEqual(at(2, 1));
        expect(undo(preset, at(1, 2))).toEqual(at(1, 1));
        expect(undo(preset, at(1, 0))).toEqual(at(1, 0));
        expect(undo(preset, at(2, 0))).toEqual(at(1, 2));
        expect(undo({ id: 'r', steps: [{ id: 'read' }] }, at(0, 0, true))).toEqual(at(0, 0));
    });

    it('reset clears the step first, then the whole dhikr', () => {
        expect(reset(at(2, 1))).toEqual(at(2, 0));
        expect(reset(at(2, 0))).toEqual(EMPTY_PROGRESS);
        expect(reset(at(2, 2, true))).toEqual(EMPTY_PROGRESS);
        expect(previous(at(2, 1))).toEqual(at(1, 0));
        expect(previous(at(0, 0))).toEqual(at(0, 0));
    });

    it('keeps the count within a lowered target', () => {
        expect(clampProgress(preset, at(1, 9))).toEqual(at(1, 3));
        expect(clampProgress(preset, at(2, 9))).toEqual(at(2, 2, true));
        expect(clampProgress(preset, at(1, 1))).toEqual(at(1, 1));
    });
});

describe('following a recording', () => {
    // The read step is not recited
    const audio: DhikrAudio = { url: '', reciter: '', timeline: { three: { start: 10, counts: [12, 14, 16] }, two: { start: 20 } } };

    it.each([
        [0, at(1, 0)],
        [12, at(1, 1)],
        [17, at(1, 3)],
        [25, at(2, 0)],
    ])('at second %i the counter shows %j', (seconds, progress) => {
        expect(progressAtTime(preset, audio, seconds)).toEqual(progress);
    });

    it('finds the second to start from', () => {
        expect(timeAtProgress(preset, audio, at(1, 0))).toBe(10);
        expect(timeAtProgress(preset, audio, at(1, 2))).toBe(14);
        expect(timeAtProgress(preset, audio, at(0, 0))).toBe(10);
        expect(timeAtProgress(preset, { ...audio, timeline: {} }, at(1, 0))).toBeNull();
    });
});
