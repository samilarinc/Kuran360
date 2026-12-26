/**
 * The signed-in account's bookmarks and dua list on the device: a copy of what the account holds, to show offline
 * (phones keep Firestore's cache in memory only), and the changes not yet in the account (userDataOps.ts). Both are
 * tagged with the account, and go with its other device copies (deviceAccount.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, runTransaction } from '@/services/firestore';
import { db } from '@/services/firebase';
import { applyUserDataOps, touchedLists, UserDataChange, UserDataLists, UserDataOp } from '@/utils/userDataOps';
import { readStored } from '@/utils/readStored';
import { createSerialQueue } from '@/utils/serialQueue';

export const USER_DATA_COPY_KEY = 'userData.copy.v1';
export const USER_DATA_PENDING_KEY = 'userData.pending.v1';

const storage = createSerialQueue();
// One send at a time: two would apply the same changes twice
const sending = createSerialQueue();

const read = async <T>(key: string, uid: string): Promise<T | null> => {
    const stored = await readStored(key) as { uid?: string; value?: T } | null;
    return stored?.uid === uid ? stored.value ?? null : null;
};

const write = (key: string, uid: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify({ uid, value }));

export const loadUserDataCopy = (uid: string) => read<UserDataLists>(USER_DATA_COPY_KEY, uid).catch(error => {
    console.error('Error reading the device copy of user data:', error);
    return null;
});

export const saveUserDataCopy = (uid: string, { bookmarks, duaList }: UserDataLists) =>
    write(USER_DATA_COPY_KEY, uid, { bookmarks, duaList }).catch(error => console.error('Error saving the device copy of user data:', error));

/** Rejects when they cannot be read: taken for none, the next change would be saved over them */
export const loadPendingOps = async (uid: string) => (await read<UserDataOp[]>(USER_DATA_PENDING_KEY, uid)) ?? [];

export const queueUserDataChanges = (uid: string, changes: UserDataChange[]) => storage(async () => {
    const ops = await loadPendingOps(uid);
    // A request accepted again while waiting to be sent is already there
    const added = changes
        .filter(change => !(change.type === 'addDua' && change.requestId && ops.some(op => op.type === 'addDua' && op.requestId === change.requestId)))
        .map((change, i) => ({ ...change, id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}` }) as UserDataOp);
    const next = [...ops, ...added];
    await write(USER_DATA_PENDING_KEY, uid, next);
    return next;
});

export interface SentUserData {
    /** The account's lists as written */
    lists: UserDataLists;
    /** The changes still waiting */
    pending: UserDataOp[];
    /** Dua requests the sent changes dealt with */
    requestIds: string[];
}

/**
 * Applies the waiting changes to the account's copy in a transaction, which reads it from the server (it fails offline,
 * and the changes stay). Null when there was nothing to send, or no account document to send it to (not made yet, or
 * the account being deleted).
 */
export const sendPendingOps = (
    uid: string,
    clean: (data: Record<string, unknown>) => UserDataLists,
): Promise<SentUserData | null> => sending(async () => {
    const ops = await loadPendingOps(uid);
    if (ops.length === 0) return null;
    const userRef = doc(db, 'users', uid, 'data', 'userData');
    const result = await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(userRef);
        // Requests are read before anything is written, as a transaction requires
        const requests = new Map<string, boolean>();
        for (const op of ops) {
            if (op.type !== 'addDua' || !op.requestId) continue;
            const ref = doc(db, 'users', uid, 'duaRequests', op.requestId);
            requests.set(op.requestId, (await transaction.get(ref)).exists());
        }
        if (!snapshot.exists()) return null;
        // A request that is gone was accepted or rejected on another device
        const apply = ops.filter(op => op.type !== 'addDua' || !op.requestId || requests.get(op.requestId));
        const lists = applyUserDataOps(clean(snapshot.data()), apply);
        const touched = touchedLists(apply);
        if (touched.bookmarks || touched.duaList) {
            transaction.update(userRef, {
                ...(touched.bookmarks && { bookmarks: lists.bookmarks }),
                ...(touched.duaList && { duaList: lists.duaList }),
            });
        }
        for (const [requestId, exists] of requests) {
            if (exists) transaction.delete(doc(db, 'users', uid, 'duaRequests', requestId));
        }
        return { lists, requestIds: [...requests.keys()] };
    });
    if (!result) return null;
    const sent = new Set(ops.map(op => op.id));
    const pending = await storage(async () => {
        const rest = (await loadPendingOps(uid)).filter(op => !sent.has(op.id));
        await write(USER_DATA_PENDING_KEY, uid, rest);
        return rest;
    });
    await saveUserDataCopy(uid, result.lists);
    return { ...result, pending };
});
