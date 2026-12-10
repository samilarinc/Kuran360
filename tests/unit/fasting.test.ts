import { fastingCountdownKind, isFastingDay, isRamadanDay } from '@/utils/fasting';

describe('fasting days', () => {
    it('are the days of Ramadan, or every day in fasting mode', () => {
        expect(isRamadanDay('12 Ramazan 1448')).toBe(true);
        expect(isFastingDay('12 Ramazan 1448', false)).toBe(true);
        expect(isFastingDay('3 Recep 1448', false)).toBe(false);
        expect(isFastingDay('3 Recep 1448', true)).toBe(true);
        expect(isFastingDay(undefined, false)).toBe(false);
    });
});

describe('fastingCountdownKind', () => {
    it('names the countdown to akşam iftar and the one to imsak sahur on fasting days only', () => {
        expect(fastingCountdownKind(4, true)).toBe('iftar');
        expect(fastingCountdownKind(0, true)).toBe('sahur');
        expect(fastingCountdownKind(2, true)).toBeNull();
        expect(fastingCountdownKind(4, false)).toBeNull();
    });
});
