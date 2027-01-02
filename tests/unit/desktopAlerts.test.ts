import { planDesktopAlerts } from '@/services/desktopPrayerNotification';
import type { PrayerNotificationConfig } from '../../modules/prayer-notification';

jest.mock('@/services/desktopBridge', () => ({ desktopBridge: () => undefined }));

const TIMES = ['06:49', '08:21', '13:10', '15:30', '17:49', '19:16'];
const day = (date: string, times: string[], offset: number) => ({
    date, times, info: '', ramadan: false,
    at: times.map(time => Date.parse(`${date}T00:00Z`) + ((Number(time.slice(0, 2)) - offset) * 60 + Number(time.slice(3))) * 60_000),
});
const config = (change: Partial<PrayerNotificationConfig> = {}) => ({
    location: 'İstanbul',
    labels: ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'],
    alerts: TIMES.map(() => ({ atTime: false, before: 0, sound: 'default' })),
    cuma: { enabled: false, before: 60 },
    fasting: { ramadan: true, mode: false, sahurBefore: 45, iftar: true },
    reminders: [],
    texts: { alertAt: '%1 vakti', alertBefore: '%1 vaktine %2 dakika', cuma: 'Cuma %2', sahur: 'Sahur %2', iftar: 'İftar vakti' },
    // 1 January 2027 is a Friday
    days: ['2026-12-31', '2027-01-01', '2027-01-02'].map(date => day(date, TIMES, 3)),
    ...change,
}) as unknown as PrayerNotificationConfig;
const NOW = new Date(2026, 11, 31, 14, 0);
const titles = (alerts: { title: string }[]) => alerts.map(alert => alert.title);

test('the own sound comes with the time itself, a reminder before it has the default one', () => {
    const alerts = config().alerts.map((alert, i) => (i === 3 ? { atTime: true, before: 15, sound: 'ezan.mp3' } : alert));
    const [before, at] = planDesktopAlerts(config({ alerts }), NOW);
    expect(before).toEqual({ at: new Date(2026, 11, 31, 15, 15).getTime(), title: 'İkindi vaktine 15 dakika', body: 'İstanbul, 15:30', sound: 'default' });
    expect(at).toEqual({ at: new Date(2026, 11, 31, 15, 30).getTime(), title: 'İkindi vakti', body: 'İstanbul, 15:30', sound: 'ezan.mp3' });
});

test('nothing in the past, and on Friday the Cuma reminder takes the place of the same öğle one', () => {
    const alerts = config().alerts.map((alert, i) => (i === 2 ? { ...alert, before: 60 } : alert));
    expect(titles(planDesktopAlerts(config({ alerts, cuma: { enabled: true, before: 60 } }), NOW))).toEqual(['Cuma 60', 'Öğle vaktine 60 dakika']);
});

test('the yatsı of a place in another time zone rings at its own instant, also after its midnight', () => {
    const alerts = config().alerts.map((alert, i) => (i === 5 ? { ...alert, atTime: true } : alert));
    const days = [day('2026-12-30', [...TIMES.slice(0, 5), '24:21'], -8), day('2026-12-31', [...TIMES.slice(0, 5), '24:22'], -8)];
    expect(planDesktopAlerts(config({ alerts, days }), new Date('2026-12-31T08:10:00Z'))).toMatchObject([
        { at: Date.parse('2026-12-31T08:21:00Z'), body: 'İstanbul, 00:21' },
        { at: Date.parse('2027-01-01T08:22:00Z'), body: 'İstanbul, 00:22' },
    ]);
});

test('sahur and iftar only on fasting days', () => {
    expect(planDesktopAlerts(config(), NOW)).toEqual([]);
    const days = config().days.map((day, i) => ({ ...day, ramadan: i === 1 }));
    expect(titles(planDesktopAlerts(config({ days }), NOW))).toEqual(['Sahur 45', 'İftar vakti']);
});
