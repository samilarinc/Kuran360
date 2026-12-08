jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));

import { FREE_COUNTER_ID } from '@/data/dhikrPresets';
import { EMPTY_PROGRESS, EMPTY_STATE, NO_TARGET, clampProgress, getProgressFraction, resolvePreset, tap } from '@/services/zikirmatik';

describe('free counter', () => {
    it('counts with no target by default and never finishes', () => {
        const preset = resolvePreset(FREE_COUNTER_ID, EMPTY_STATE)!;
        expect(preset.steps[0].unlimited).toBe(true);
        let progress = EMPTY_PROGRESS;
        for (let i = 0; i < 200; i++) progress = tap(preset, progress).progress;
        expect(progress).toEqual({ step: 0, count: 200, done: false });
        expect(getProgressFraction(preset, progress)).toBe(0);
    });

    it('takes a target and finishes at it', () => {
        const preset = resolvePreset(FREE_COUNTER_ID, { ...EMPTY_STATE, targets: { [FREE_COUNTER_ID]: 3 } })!;
        expect(preset.steps[0]).toMatchObject({ count: 3, unlimited: false });
        let result = tap(preset, EMPTY_PROGRESS);
        result = tap(preset, result.progress);
        result = tap(preset, result.progress);
        expect(result.reachedTarget).toBe(true);
        expect(result.progress.done).toBe(true);
    });

    it('goes back to no target, keeping the count', () => {
        const preset = resolvePreset(FREE_COUNTER_ID, { ...EMPTY_STATE, targets: { [FREE_COUNTER_ID]: NO_TARGET } })!;
        expect(preset.steps[0].unlimited).toBe(true);
        expect(clampProgress(preset, { step: 0, count: 150, done: false })).toEqual({ step: 0, count: 150, done: false });
    });
});
