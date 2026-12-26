/**
 * Syncs the "My Verses" list (myVerses.ts) with the signed-in account, in users/{uid}/data/myVerses. The device copy
 * stays the working one (signed out and offline everything works); signed in, each account snapshot is merged into it
 * (myVersesMerge.ts) and the device's changes are sent to the account.
 */
import { doc, onSnapshot, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { getMyVersesState, mergeRemoteMyVerses, onMyVersesWrite } from '@/services/myVerses';
import { normalizeMyVerses } from '@/services/myVersesMerge';
import { stableJson } from '@/services/fastingKazaMerge';
import { onSignOutFlush } from '@/services/deviceAccount';
import { createSerialQueue } from '@/utils/serialQueue';

export const myVersesRef = (uid: string) => doc(db, 'users', uid, 'data', 'myVerses');

// Snapshots and pushes one at a time, so a push never sends a half-merged device copy
const serial = createSerialQueue();

/**
 * Starts syncing for `uid` (null: signed out, nothing to do) and returns the stop function. Nothing is sent before the
 * account's copy has been read from the server and merged, so a device copy never overwrites data it has not seen.
 */
export const startMyVersesSync = (uid: string | null) => {
    if (!uid) return () => { };
    let active = true;
    let ready = false;
    // Whether the account's copy has been seen, to tell a deleted copy from one never made
    let seen = false;
    // What the account holds as far as this device knows, to skip sending the same thing back
    let remoteJson: string | null = null;

    const push = () => serial(async () => {
        if (!active || !ready) return;
        const items = await getMyVersesState();
        const json = stableJson(items);
        if (json === remoteJson) return;
        remoteJson = json;
        await setDoc(myVersesRef(uid), { items }).catch(error => {
            remoteJson = null;
            console.error('Error syncing my verses:', error);
        });
    });

    const unsubscribe = onSnapshot(myVersesRef(uid), { includeMetadataChanges: true }, snapshot => {
        // A cached copy may be behind the server's; wait for the server before merging and sending
        if (snapshot.metadata.fromCache) return;
        // This device's own write on its way (a deletion is still looked at)
        if (snapshot.metadata.hasPendingWrites && snapshot.exists()) return;
        const remote = snapshot.exists() ? normalizeMyVerses(snapshot.data()?.items) : null;
        serial(async () => {
            if (!active) return;
            // Gone after it was there: the account is being deleted (deleteUserData), so don't send it back
            if (!remote && seen) {
                active = false;
                return;
            }
            seen ||= !!remote;
            // Only the metadata changed: already merged
            if (ready && remote && stableJson(remote) === remoteJson) return;
            remoteJson = remote ? stableJson(remote) : null;
            if (remote) await mergeRemoteMyVerses(remote);
            ready = true;
        }).then(push).catch(error => console.error('Error merging my verses:', error));
    }, error => console.error('Error listening to my verses:', error));

    onMyVersesWrite(() => { push().catch(() => { }); });

    const stopFlush = onSignOutFlush(async () => {
        await push();
        return active && ready && remoteJson !== null;
    });

    return () => {
        stopFlush();
        active = false;
        unsubscribe();
        onMyVersesWrite(null);
    };
};
