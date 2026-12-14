/**
 * Activity for a yearly recap, kept in Firestore under users/{uid}/activity/{year}: per day only three numbers
 * (pages read, seconds listened, dhikr taps) plus two running totals per surah. One small document a year, so it
 * stays tiny. Counts are gathered in memory and written in one batch every so often (the writes are increments,
 * so several devices add up). Signed-out users are not logged.
 */
import { doc, increment, setDoc } from '@/services/firestore';
import { auth, db } from '@/services/firebase';
import { dateKey } from '@/services/threeMonths';

/** A page counts as read after it stayed open this long */
export const PAGE_READ_DWELL_MS = 6000;
const FLUSH_MS = 30000;

type Counts = { p: number; l: number; d: number };
interface Pending {
    days: Record<string, Counts>;
    readBySurah: Record<string, number>;
    listenBySurah: Record<string, number>;
}

// Per year, so a day that crosses New Year's goes to the right document
const pending = new Map<string, Pending>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const bucket = (): { entry: Pending; day: Counts } => {
    const key = dateKey(new Date());
    const year = key.slice(0, 4);
    let entry = pending.get(year);
    if (!entry) {
        entry = { days: {}, readBySurah: {}, listenBySurah: {} };
        pending.set(year, entry);
    }
    if (!entry.days[key]) entry.days[key] = { p: 0, l: 0, d: 0 };
    return { entry, day: entry.days[key] };
};

export const flushActivityLog = async () => {
    if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
    }
    const uid = auth.currentUser?.uid;
    if (!uid) {
        pending.clear();
        return;
    }
    const batches = Array.from(pending.entries());
    pending.clear();
    for (const [year, entry] of batches) {
        const days: Record<string, Record<string, unknown>> = {};
        for (const [key, c] of Object.entries(entry.days)) {
            days[key] = {};
            if (c.p) days[key].p = increment(c.p);
            if (c.l) days[key].l = increment(c.l);
            if (c.d) days[key].d = increment(c.d);
        }
        const bump = (m: Record<string, number>) =>
            Object.fromEntries(Object.entries(m).map(([k, v]) => [k, increment(v)]));
        try {
            await setDoc(
                doc(db, 'users', uid, 'activity', year),
                { days, readBySurah: bump(entry.readBySurah), listenBySurah: bump(entry.listenBySurah) },
                { merge: true },
            );
        } catch {
            // A lost batch only costs a few counts in a recap, so it isn't retried
        }
    }
};

const schedule = () => {
    if (!flushTimer) flushTimer = setTimeout(flushActivityLog, FLUSH_MS);
};

export const logPageRead = (surah: number | undefined) => {
    if (!auth.currentUser) return;
    const { entry, day } = bucket();
    day.p += 1;
    if (surah) entry.readBySurah[surah] = (entry.readBySurah[surah] ?? 0) + 1;
    schedule();
};

export const logListen = (surah: number, seconds: number) => {
    if (!auth.currentUser || !(seconds > 0)) return;
    const whole = Math.round(seconds);
    const { entry, day } = bucket();
    day.l += whole;
    entry.listenBySurah[surah] = (entry.listenBySurah[surah] ?? 0) + whole;
    schedule();
};

export const logDhikr = (taps = 1) => {
    if (!auth.currentUser) return;
    bucket().day.d += taps;
    schedule();
};
