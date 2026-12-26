/**
 * Kaza tracking: how many prayers (and the vitir) and fasting days are owed, kept on the device and, signed in,
 * synced with the account (fastingKazaSync.ts).
 * Prayers answered "Kılmadım" on a prayer notification are added on their own, once each.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMissedPrayers, makeUpMissedPrayer } from '@/services/prayerTimes';
import { isViewAsActive } from '@/services/viewAsMode';
import {
    KazaTally, kazaCountsOf, normalizeKazaTally, mergeKazaTally, stableJson, tallyFromCounts, withKazaCounts,
} from '@/services/fastingKazaMerge';
import { notifyFastingKazaWrite } from '@/services/fastingKazaSignal';
import { readStored } from '@/utils/readStored';
import { createSerialQueue } from '@/utils/serialQueue';

export const KAZA_PRAYERS = ['sabah', 'ogle', 'ikindi', 'aksam', 'yatsi', 'vitir'] as const;
export type KazaKey = typeof KAZA_PRAYERS[number] | 'oruc';
export type KazaCounts = Record<KazaKey, number>;

/** PRAYER_KEYS index of each prayer on the notification kaza list (güneş has no kaza) */
const NOTIFICATION_INDEX: Partial<Record<KazaKey, number>> = { sabah: 0, ogle: 2, ikindi: 3, aksam: 4, yatsi: 5 };
const notificationKey = (entry: string) => {
    const index = Number(entry.split(':')[1]);
    return (Object.keys(NOTIFICATION_INDEX) as KazaKey[]).find(k => NOTIFICATION_INDEX[k] === index);
};

const STORAGE_KEY = 'kaza.tracker.v1';

interface Stored {
    /** The counts shown; also kept for app versions from before the tally */
    counts: KazaCounts;
    /** Notification kaza entries ("yyyy-MM-dd:index") already added to the counts */
    imported: string[];
    /** What the counts come from (see KazaTally); missing in data saved before the account sync */
    owed?: KazaCounts;
    madeUp?: KazaCounts;
}

interface Local {
    tally: KazaTally;
    imported: string[];
}

/** Rejects when the stored counts cannot be read, so nothing is saved over them */
const read = async (): Promise<Local> => {
    const stored = await readStored(STORAGE_KEY) as Partial<Stored> | null;
    if (!stored) return { tally: normalizeKazaTally(null), imported: [] };
    // Saved before the tally: all of the counts are owed
    const tally = normalizeKazaTally(stored.owed ? stored : tallyFromCounts(stored.counts));
    return { tally, imported: stored.imported ?? [] };
};

type Listener = (counts: KazaCounts) => void;
const listeners = new Set<Listener>();

/** Called with the new counts whenever they are written (here or by the account sync), so open screens show them */
export const subscribeKaza = (listener: Listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const write = async (local: Local) => {
    const counts = kazaCountsOf(local.tally);
    const stored: Stored = { counts, imported: local.imported, owed: local.tally.owed, madeUp: local.tally.madeUp };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    notifyFastingKazaWrite();
    listeners.forEach(listener => listener(counts));
};

// Every change reads the stored tally first, so they run one at a time
const serial = createSerialQueue();

/** The stored tally with the prayers newly answered "Kılmadım" on a notification added (and saved) */
const readWithNotifications = async (): Promise<Local> => {
    const stored = await read();
    // The notification's kaza list is the device owner's, not the viewed user's
    if (isViewAsActive()) return stored;
    const missed = getMissedPrayers().map(entry => `${entry.date}:${entry.index}`);
    const fresh = missed.filter(entry => !stored.imported.includes(entry));
    const tally: KazaTally = { owed: { ...stored.tally.owed }, madeUp: { ...stored.tally.madeUp } };
    for (const entry of fresh) {
        const key = notificationKey(entry);
        if (key) tally.owed[key] += 1;
    }
    // Entries made up on the notification side leave its list; take them off the counts and forget them here too
    for (const entry of stored.imported.filter(e => !missed.includes(e))) {
        const key = notificationKey(entry);
        if (key && kazaCountsOf(tally)[key] > 0) tally.madeUp[key] += 1;
    }
    const next = { tally, imported: missed };
    if (fresh.length || next.imported.length !== stored.imported.length || next.imported.some(entry => !stored.imported.includes(entry))) {
        // Not saved: the same entries are taken in again on the next read
        await write(next).catch(error => console.error('Error saving the missed prayers:', error));
    }
    return next;
};

/** The counts, with the prayers newly answered "Kılmadım" on a notification added */
export const loadKaza = () => serial(async () => kazaCountsOf((await readWithNotifications()).tally)).catch(error => {
    console.error('Error reading the kaza tracker:', error);
    return kazaCountsOf(normalizeKazaTally(null));
});

/** Changes the counts from the stored ones: a rise counts as owed, a fall as made up */
export const updateKaza = (change: (counts: KazaCounts) => KazaCounts) => serial(async () => {
    const local = await readWithNotifications();
    const tally = withKazaCounts(local.tally, change(kazaCountsOf(local.tally)));
    await write({ ...local, tally });
    return kazaCountsOf(tally);
});

/**
 * One made up: the count goes down, and the oldest matching prayer leaves the notification
 * kaza list so it is no longer reminded.
 */
export const makeUpOne = (key: KazaKey) => serial(async () => {
    const local = await readWithNotifications();
    const tally: KazaTally = { owed: local.tally.owed, madeUp: { ...local.tally.madeUp } };
    if (kazaCountsOf(tally)[key] > 0) tally.madeUp[key] += 1;
    const index = NOTIFICATION_INDEX[key];
    const oldest = index === undefined || isViewAsActive()
        ? undefined
        : getMissedPrayers().filter(entry => entry.index === index).sort((a, b) => a.date.localeCompare(b.date))[0];
    // Already taken off the count here, so loading must not subtract it again
    const imported = oldest ? local.imported.filter(e => e !== `${oldest.date}:${oldest.index}`) : local.imported;
    await write({ tally, imported });
    if (oldest) makeUpMissedPrayer(oldest.date, oldest.index);
    return kazaCountsOf(tally);
});

/** The device's tally, for the account sync */
export const loadKazaTally = async (): Promise<KazaTally> => (await read()).tally;

/** Merges the account's tally into the device's (see mergeKazaTally), saving it when it changed */
export const mergeRemoteKaza = (remote: KazaTally) => serial(async () => {
    const local = await read();
    const tally = mergeKazaTally(local.tally, remote);
    if (stableJson(tally) !== stableJson(local.tally)) await write({ ...local, tally });
    return tally;
});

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
