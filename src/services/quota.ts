import { doc, runTransaction, serverTimestamp, Timestamp } from '@/services/firestore';
import type { DocumentData, DocumentReference } from '@/services/firestore';
import { db } from '@/services/firebase';

/**
 * Daily limits on what people send, since there is no server to hold them. Each send moves a counter in the same
 * transaction, and firestore.rules refuses one without the other. Signed-in users have a counter of their own;
 * signed-out senders share one, so a flood of theirs can't stop anyone who is signed in.
 */
type QuotaKind = 'dua' | 'bugReport' | 'contentReport' | 'hatim';

/** Sends in 24 hours. Same values as the quotas rule in firestore.rules */
const LIMITS: Record<QuotaKind, { user: number; shared: number }> = {
    dua: { user: 20, shared: 100 },
    bugReport: { user: 20, shared: 200 },
    contentReport: { user: 30, shared: 200 },
    hatim: { user: 10, shared: 0 },
};
const WINDOW_MS = 24 * 60 * 60 * 1000;
const TRIES = 4;

/**
 * Creates `ref` and counts it. `sharedId` names the counter signed-out senders share; `stepId` is what the rules expect
 * the step to name (the new document's id by default). Throws 'limit' when the day's sends are used up.
 */
export const createWithQuota = (
    kind: QuotaKind,
    uid: string | null | undefined,
    ref: DocumentReference,
    data: DocumentData,
    { sharedId = 'all', stepId = ref.id }: { sharedId?: string; stepId?: string } = {},
): Promise<void> => {
    const quotaRef = uid ? doc(db, 'quotas', kind, 'user', uid) : doc(db, 'quotas', kind, 'shared', sharedId);
    const max = LIMITS[kind][uid ? 'user' : 'shared'];
    const send = () => runTransaction(db, async transaction => {
        const quota = (await transaction.get(quotaRef)).data();
        const inWindow = !!quota && Date.now() - (quota.windowStart as Timestamp).toMillis() < WINDOW_MS;
        if (inWindow && quota.count >= max) throw new Error('limit');
        transaction.set(quotaRef, {
            windowStart: inWindow ? quota.windowStart : serverTimestamp(),
            count: inWindow ? quota.count + 1 : 1,
            lastAt: serverTimestamp(),
            lastId: stepId,
        });
        transaction.set(ref, data);
    });
    // Two senders moving the shared counter at once: the rules refuse the later one, which Firestore doesn't retry by itself
    const attempt = (left: number): Promise<void> =>
        send().catch(error => {
            if (error?.code !== 'permission-denied' || left <= 1) throw error;
            return attempt(left - 1);
        });
    return attempt(uid ? 1 : TRIES);
};
