import { createListenMeter } from '../../src/utils/listenMeter';

const setup = () => {
    const log = jest.fn();
    return { log, meter: createListenMeter(log) };
};

describe('createListenMeter', () => {
    it('adds up playing time and skips seeks and pauses', () => {
        const { log, meter } = setup();
        meter.tick(2, 0, true);
        meter.tick(2, 1000, true);
        meter.tick(2, 60000, true); // seek
        meter.tick(2, 61000, false);
        meter.tick(2, 62000, true); // was paused
        meter.tick(2, 500, true); // back
        meter.flush();
        expect(log.mock.calls).toEqual([[2, 2]]);
    });

    it('logs each surah on its own and flushes long stretches', () => {
        const { log, meter } = setup();
        for (let ms = 0; ms <= 12000; ms += 1000) meter.tick(1, ms, true);
        meter.tick(2, 13000, true);
        meter.flush();
        meter.flush();
        expect(log.mock.calls).toEqual([[1, 10], [1, 2], [2, 1]]);
    });
});
