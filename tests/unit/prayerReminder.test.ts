import { PrayerTime } from '@/types';

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore[key] ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore[key] = value; }),
}));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('../../modules/prayer-notification', () => ({
    PrayerNotification: { getMissedPrayers: () => ['2026-12-26:3'], getAnsweredPrayers: () => ['2026-12-26:2', '2026-12-26:3'], markPrayed: jest.fn() },
}));

import { PrayerNotification } from '../../modules/prayer-notification';
import { endingPrayer, loadPrayed, markPrayed } from '@/services/prayerReminder';
import { isPrayerAnswered } from '@/services/prayerTimes';

const times: PrayerTime[] = Array.from({ length: 365 }, (_, i) => {
    const date = new Date(2026, 0, i + 1);
    return {
        date_index: i + 1, miladi: `${date.getDate()} Ocak 2026`, hicri: '1 Recep 1400',
        imsak: '06:00', gunes: '08:00', ogle: '13:00', ikindi: '15:00', aksam: '17:00', yatsi: '19:00',
    };
});
const at = (day: number, hours: number, minutes: number) => endingPrayer(times, new Date(2026, 11, day, hours, minutes), 'Europe/Istanbul');

describe('the prayer running out', () => {
    it('shows only in the last half hour', () => {
        expect(at(26, 16, 29)).toBeNull();
        expect(at(26, 16, 30)).toEqual({
            id: '2026-12-26:3', key: 'ikindi', minutes: 30, startsAt: '15:00', endsAt: '17:00', passed: 0.75,
        });
        expect(at(26, 16, 59)?.minutes).toBe(1);
        const atSecond = (minutes: number, seconds: number) => endingPrayer(times, new Date(2026, 11, 26, 16, minutes, seconds), 'Europe/Istanbul');
        expect(atSecond(57, 32)?.minutes).toBe(2);
        expect(atSecond(59, 30)?.minutes).toBe(0);
        expect(at(26, 17, 0)).toBeNull();
    });

    it('ends Fajr at sunrise and has nothing before Dhuhr', () => {
        expect(at(26, 7, 45)).toMatchObject({ key: 'imsak', minutes: 15 });
        expect(at(26, 12, 45)).toBeNull();
    });

    it('counts Isha after midnight to the evening before', () => {
        expect(at(26, 5, 40)).toMatchObject({ id: '2026-12-25:5', key: 'yatsi', minutes: 20, startsAt: '19:00', endsAt: '06:00' });
    });

    it('keeps the marks and answers the notification too', async () => {
        for (let i = 0; i < 7; i++) await markPrayed(`2026-12-2${i}:3`);
        expect(await loadPrayed()).toEqual(['2026-12-22:3', '2026-12-23:3', '2026-12-24:3', '2026-12-25:3', '2026-12-26:3']);
        expect(PrayerNotification!.markPrayed).toHaveBeenLastCalledWith('2026-12-26', 3);
    });

    it('knows what was answered on a notification; older builds only tell the missed ones', () => {
        expect(isPrayerAnswered('2026-12-26:2')).toBe(true);
        expect(isPrayerAnswered('2026-12-26:4')).toBe(false);
        PrayerNotification!.getAnsweredPrayers = undefined;
        expect(isPrayerAnswered('2026-12-26:2')).toBe(false);
        expect(isPrayerAnswered('2026-12-26:3')).toBe(true);
    });
});
