/**
 * Syncs the personal hatims (personalHatim.ts) with the signed-in account, in users/{uid}/data/personalHatims. The
 * device copy stays the working one (signed out and offline everything works as before); signed in, each account
 * snapshot is merged into it (personalHatimMerge.ts) and the device's changes are sent to the account.
 *
 * Pages read while reading come one every few seconds to a minute, so they are sent together, at most every
 * PAGE_PUSH_DELAY_MS and when the app goes to the background. Anything left unsent stays on the device and goes out
 * after the next merge, as the merged copy then differs from the account's.
 */
import { AppState } from 'react-native';
import { doc, onSnapshot, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { getPersonalHatimsState, mergeRemotePersonalHatims, onPersonalHatimsWrite } from '@/services/personalHatim';
import { normalizePersonalHatims, PersonalHatimsState } from '@/services/personalHatimMerge';
import { stableJson } from '@/services/fastingKazaMerge';
import { onSignOutFlush } from '@/services/deviceAccount';
import { createSerialQueue } from '@/utils/serialQueue';

const PAGE_PUSH_DELAY_MS = 20_000;

export const personalHatimsRef = (uid: string) => doc(db, 'users', uid, 'data', 'personalHatims');

// Snapshots and pushes one at a time, so a push never sends a half-merged device copy
const serial = createSerialQueue();

/**
 * Starts syncing for `uid` (null: signed out, nothing to do; the device copy stays as it is) and returns the stop
 * function. Nothing is sent before the account's copy has been read from the server and merged, so a device copy
 * never overwrites data it has not seen.
 */
export const startPersonalHatimSync = (uid: string | null) => {
    if (!uid) return () => { };
    let active = true;
    let ready = false;
    // What the account holds as far as this device knows, to skip sending the same thing back
    let remoteJson: string | null = null;
    // Whether the account's copy has been seen, to tell a deleted copy from one never made
    let seen = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const push = () => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        return serial(async () => {
            if (!active || !ready) return;
            // JSON round trip: Firestore refuses undefined fields
            const next = JSON.parse(JSON.stringify(await getPersonalHatimsState())) as PersonalHatimsState;
            const json = stableJson(next);
            if (json === remoteJson) return;
            remoteJson = json;
            await setDoc(personalHatimsRef(uid), next).catch(error => {
                remoteJson = null;
                console.error('Error syncing personal hatims:', error);
            });
        });
    };

    // Pages read: the first one starts the wait, the ones read meanwhile go with it
    const pushSoon = () => {
        timer ??= setTimeout(() => { push().catch(() => { }); }, PAGE_PUSH_DELAY_MS);
    };

    const unsubscribe = onSnapshot(personalHatimsRef(uid), { includeMetadataChanges: true }, snapshot => {
        // A cached copy may be behind the server's; wait for the server before merging and sending
        if (snapshot.metadata.fromCache) return;
        // This device's own write on its way (a deletion is still looked at)
        if (snapshot.metadata.hasPendingWrites && snapshot.exists()) return;
        const remote = snapshot.exists() ? normalizePersonalHatims(snapshot.data()) : null;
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
            if (remote) await mergeRemotePersonalHatims(remote);
            ready = true;
        }).then(push).catch(error => console.error('Error merging personal hatims:', error));
    }, error => console.error('Error listening to personal hatims:', error));

    onPersonalHatimsWrite(urgent => {
        if (urgent) push().catch(() => { });
        else pushSoon();
    });

    // Pages waiting to go are sent before the app may be closed
    const appState = AppState.addEventListener('change', next => {
        if (next !== 'active' && timer) push().catch(() => { });
    });

    const stopFlush = onSignOutFlush(async () => {
        await push();
        return active && ready && remoteJson !== null;
    });

    return () => {
        stopFlush();
        active = false;
        if (timer) clearTimeout(timer);
        timer = null;
        unsubscribe();
        appState.remove();
        onPersonalHatimsWrite(null);
    };
};
