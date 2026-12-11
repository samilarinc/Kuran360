/**
 * Kaza tracking: how many prayers (and the vitir) and fasting days are owed, kept on the device.
 * Prayers answered "Kılmadım" on a prayer notification are added on their own, once each.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMissedPrayers, makeUpMissedPrayer } from '@/services/prayerTimes';

export const KAZA_PRAYERS = ['sabah', 'ogle', 'ikindi', 'aksam', 'yatsi', 'vitir'] as const;
export type KazaKey = typeof KAZA_PRAYERS[number] | 'oruc';
export type KazaCounts = Record<KazaKey, number>;

/** PRAYER_KEYS index of each prayer on the notification kaza list (güneş has no kaza) */
const NOTIFICATION_INDEX: Partial<Record<KazaKey, number>> = { sabah: 0, ogle: 2, ikindi: 3, aksam: 4, yatsi: 5 };

const STORAGE_KEY = 'kaza.tracker.v1';

interface Stored {
    counts: KazaCounts;
    /** Notification kaza entries ("yyyy-MM-dd:index") already added to the counts */
    imported: string[];
}

const EMPTY: KazaCounts = { sabah: 0, ogle: 0, ikindi: 0, aksam: 0, yatsi: 0, vitir: 0, oruc: 0 };

const read = async (): Promise<Stored> => {
    try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) {
            const parsed = JSON.parse(stored) as Partial<Stored>;
            return { counts: { ...EMPTY, ...parsed.counts }, imported: parsed.imported ?? [] };
        }
    } catch { }
    return { counts: { ...EMPTY }, imported: [] };
};

const write = (stored: Stored) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));

/** The counts, with the prayers newly answered "Kılmadım" on a notification added */
export const loadKaza = async (): Promise<KazaCounts> => {
    const stored = await read();
    const missed = getMissedPrayers().map(entry => `${entry.date}:${entry.index}`);
    const fresh = missed.filter(entry => !stored.imported.includes(entry));
    for (const entry of fresh) {
        const index = Number(entry.split(':')[1]);
        const key = (Object.keys(NOTIFICATION_INDEX) as KazaKey[]).find(k => NOTIFICATION_INDEX[k] === index);
        if (key) stored.counts[key] += 1;
    }
    // Entries made up on the notification side leave its list; take them off the counts and forget them here too
    for (const entry of stored.imported.filter(entry => !missed.includes(entry))) {
        const index = Number(entry.split(':')[1]);
        const key = (Object.keys(NOTIFICATION_INDEX) as KazaKey[]).find(k => NOTIFICATION_INDEX[k] === index);
        if (key) stored.counts[key] = Math.max(0, stored.counts[key] - 1);
    }
    const next = { counts: stored.counts, imported: missed };
    if (fresh.length || next.imported.length !== stored.imported.length || next.imported.some(entry => !stored.imported.includes(entry))) await write(next);
    return stored.counts;
};

export const saveKazaCounts = async (counts: KazaCounts) => {
    const stored = await read();
    await write({ ...stored, counts });
};

/**
 * One made up: the count goes down, and the oldest matching prayer leaves the notification
 * kaza list so it is no longer reminded.
 */
export const makeUpOne = async (counts: KazaCounts, key: KazaKey): Promise<KazaCounts> => {
    const next = { ...counts, [key]: Math.max(0, counts[key] - 1) };
    const index = NOTIFICATION_INDEX[key];
    if (index !== undefined) {
        const oldest = getMissedPrayers().filter(entry => entry.index === index).sort((a, b) => a.date.localeCompare(b.date))[0];
        if (oldest) {
            // Already taken off the count here, so loadKaza must not subtract it again
            const stored = await read();
            const entry = `${oldest.date}:${oldest.index}`;
            await write({ counts: stored.counts, imported: stored.imported.filter(e => e !== entry) });
            makeUpMissedPrayer(oldest.date, oldest.index);
        }
    }
    await saveKazaCounts(next);
    return next;
};

/** Days of prayers owed for a span given in years, months and days (a month counted as 30 days, a year as 365) */
export const daysOfSpan = (years: number, months: number, days: number) =>
    Math.max(0, Math.round(years) * 365 + Math.round(months) * 30 + Math.round(days));

/** Days from `start` to `end`, both included; 0 when the range is backwards */
export const daysBetween = (start: Date, end: Date) => {
    const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.max(0, Math.round((utc(end) - utc(start)) / 86400000) + 1);
};

/** `days` of every prayer and the vitir added to the counts */
export const withPrayerDays = (counts: KazaCounts, days: number): KazaCounts => {
    const next = { ...counts };
    for (const key of KAZA_PRAYERS) next[key] += days;
    return next;
};
