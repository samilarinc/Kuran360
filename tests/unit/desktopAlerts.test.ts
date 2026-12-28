import { planDesktopAlerts } from '@/services/desktopPrayerNotification';
import type { PrayerNotificationConfig } from '../../modules/prayer-notification';

jest.mock('@/services/desktopBridge', () => ({ desktopBridge: () => undefined }));

const TIMES = ['06:49', '08:21', '13:10', '15:30', '17:49', '19:16'];
const config = (change: Partial<PrayerNotificationConfig> = {}) => ({
    location: 'İstanbul',
    labels: ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'],
    alerts: TIMES.map(() => ({ atTime: false, before: 0, sound: 'default' })),
    cuma: { enabled: false, before: 60 },
    fasting: { ramadan: true, mode: false, sahurBefore: 45, iftar: true },
    reminders: [],
    texts: { alertAt: '%1 vakti', alertBefore: '%1 vaktine %2 dakika', cuma: 'Cuma %2', sahur: 'Sahur %2', iftar: 'İftar vakti' },
    // 1 January 2027 is a Friday
    days: ['2026-12-31', '2027-01-01', '2027-01-02'].map(date => ({ date, times: TIMES, info: '', ramadan: false })),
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

test('sahur and iftar only on fasting days', () => {
    expect(planDesktopAlerts(config(), NOW)).toEqual([]);
    const days = config().days.map((day, i) => ({ ...day, ramadan: i === 1 }));
    expect(titles(planDesktopAlerts(config({ days }), NOW))).toEqual(['Sahur 45', 'İftar vakti']);
});
