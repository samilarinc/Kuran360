import { createPositionWatch } from '@/services/positionWatch';
import type { Fix } from '@/utils/routeFollowing';

const fix = (accuracy = 10, lat = 0): Fix => ({ lat, lng: 0, accuracy, time: Date.now() });

/** A phone whose positions the test hands out */
const phone = () => {
    const heard: ((fix: Fix) => void)[] = [], removed: number[] = [], states: string[] = [];
    let once: () => Promise<Fix> = () => new Promise(() => { });
    let open: () => Promise<void> = async () => { };
    const watch = createPositionWatch({
        watch: async onFix => {
            const number = heard.push(onFix) - 1;
            await open();
            return { remove: () => { removed.push(number); } };
        },
        once: () => once(),
    }, (_, state) => { if (states[states.length - 1] !== state) states.push(state); });
    return {
        watch, heard, removed, states,
        answerOnce: (next: () => Promise<Fix>) => { once = next; },
        openWith: (next: () => Promise<void>) => { open = next; },
    };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('gives up after a while without a position, every time it is asked', async () => {
    const { watch, states, heard } = phone();
    for (let i = 0; i < 2; i++) {
        const asked = watch.current();
        await jest.advanceTimersByTimeAsync(20_000);
        await expect(asked).resolves.toBeNull();
        expect(states[states.length - 1]).toBe('missing');
    }
    const asked = watch.current();
    heard[0](fix());
    await expect(asked).resolves.toMatchObject({ accuracy: 10 });
    expect(states[states.length - 1]).toBe('found');
});

test('listens once however often it is asked, and lets go even of a watch that opens late', async () => {
    const { watch, heard, removed, openWith } = phone();
    let opened = () => { };
    openWith(() => new Promise(resolve => { opened = resolve; }));
    void watch.current();
    void watch.current();
    watch.listen();
    expect(heard).toHaveLength(1);
    watch.stop();
    opened();
    await jest.advanceTimersByTimeAsync(0);
    expect(removed).toEqual([0]);
});

test('standing still is not losing the position, no answer is', async () => {
    const { watch, heard, states, answerOnce } = phone();
    watch.listen();
    heard[0](fix());
    answerOnce(async () => fix());
    await jest.advanceTimersByTimeAsync(60_000);
    expect(states).toEqual(['searching', 'found']);
    answerOnce(() => Promise.reject(new Error('switched off')));
    await jest.advanceTimersByTimeAsync(20_000);
    expect(states[states.length - 1]).toBe('lost');
    heard[0](fix());
    expect(states[states.length - 1]).toBe('found');
});

test('a precise position is fresh and good, or none', async () => {
    const { watch, heard, answerOnce } = phone();
    watch.listen();
    heard[0](fix(1500));
    const rough = watch.precise(50);
    heard[0](fix(300));
    await jest.advanceTimersByTimeAsync(10_000);
    await expect(rough).resolves.toBeNull();

    heard[0](fix(20));
    await expect(watch.precise(50)).resolves.toMatchObject({ accuracy: 20 });

    // Long ago: where the user stood, not where they stand
    answerOnce(() => new Promise(() => { }));
    await jest.advanceTimersByTimeAsync(40_000);
    const later = watch.precise(50);
    heard[0](fix(12, 1));
    await expect(later).resolves.toMatchObject({ lat: 1 });
});

test('opens again by itself when location was switched off at first', async () => {
    const { watch, heard, states, openWith } = phone();
    openWith(() => Promise.reject(new Error('switched off')));
    watch.listen();
    await jest.advanceTimersByTimeAsync(0);
    expect(states[states.length - 1]).toBe('missing');
    openWith(async () => { });
    await jest.advanceTimersByTimeAsync(20_000);
    expect(heard).toHaveLength(2);
});
