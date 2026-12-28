import { getVerseIndexAfterBreak, getVerseStepIndex } from '../../src/utils/pageAudio';

describe('stepping by verse in a page file', () => {
    const starts = [0, 10000, 25000];
    const step = (positionMs: number, command: 'previous' | 'next') => getVerseStepIndex(starts, positionMs, command, 3000);

    it('goes to the next verse', () => {
        expect(step(0, 'next')).toBe(1);
        expect(step(24999, 'next')).toBe(2);
    });

    it('restarts a verse under way and goes back from one that has just started', () => {
        expect(step(20000, 'previous')).toBe(1);
        expect(step(11000, 'previous')).toBe(0);
    });

    it('goes on from verse to verse when pressed again at once', () => {
        expect(step(starts[step(500, 'next')], 'next')).toBe(2);
        expect(step(starts[step(26000, 'previous')], 'previous')).toBe(0);
    });

    it('leaves the file at either end', () => {
        expect(step(30000, 'next')).toBe(starts.length);
        expect(step(1000, 'previous')).toBe(-1);
    });
});

it('goes on from the verse a recording broke off in, or from the next one at its very end', () => {
    const starts = [0, 10000, 25000];
    expect(getVerseIndexAfterBreak(starts, 5000)).toBe(0);
    expect(getVerseIndexAfterBreak(starts, 9600)).toBe(1);
    expect(getVerseIndexAfterBreak(starts, 25000)).toBe(2);
    expect(getVerseIndexAfterBreak(starts, 60000)).toBe(2);
});
