/**
 * Settings changed on this device and not yet known to be in the account, per field with when each was changed. The
 * account document keeps the same times in `changedAt`, so a change never replaces one made later elsewhere.
 */
import { AppSettings } from '@/types';

export interface PendingSettings {
    uid: string;
    values: Partial<AppSettings>;
    at: Record<string, number>;
}

export type CloudSettings = Partial<AppSettings> & { changedAt?: Record<string, number> };

export const addPendingSettings = (
    pending: PendingSettings | null, uid: string, changes: Partial<AppSettings>, now: number,
): PendingSettings => {
    const mine = pending?.uid === uid ? pending : null;
    return {
        uid,
        values: { ...mine?.values, ...changes },
        at: { ...mine?.at, ...Object.fromEntries(Object.keys(changes).map(key => [key, now])) },
    };
};

const keep = (pending: PendingSettings, keys: string[]): PendingSettings | null => (keys.length === 0 ? null : {
    uid: pending.uid,
    values: Object.fromEntries(keys.map(key => [key, pending.values[key as keyof AppSettings]])) as Partial<AppSettings>,
    at: Object.fromEntries(keys.map(key => [key, pending.at[key]])),
});

/** The pending fields the account has no later change of; null when none, or when they are another account's */
export const newerThanCloud = (pending: PendingSettings | null, uid: string, cloud: CloudSettings): PendingSettings | null =>
    pending?.uid === uid
        ? keep(pending, Object.keys(pending.values).filter(key => (cloud.changedAt?.[key] ?? 0) <= pending.at[key]))
        : null;

/** What is still pending after `sent` reached the account: fields changed again meanwhile stay */
export const withoutSent = (pending: PendingSettings | null, sent: PendingSettings): PendingSettings | null =>
    pending?.uid === sent.uid
        ? keep(pending, Object.keys(pending.values).filter(key => pending.at[key] !== sent.at[key]))
        : pending;

/** The write that sends the pending fields (merged into the document) */
export const settingsWrite = (pending: PendingSettings) => ({ ...pending.values, changedAt: pending.at });
