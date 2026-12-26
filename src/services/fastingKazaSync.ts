/**
 * Syncs the fasting log (threeMonths.ts) and the kaza tracker (kazaTracker.ts) with the signed-in account, in
 * users/{uid}/data/fastingKaza. The device copies stay the working ones (signed out and offline everything works as
 * before); signed in, each account snapshot is merged into them (fastingKazaMerge.ts) and every device write is sent
 * to the account.
 *
 * Both live in one document so a snapshot always carries a missed Ramazan day together with the owed fast it added:
 * the log's merge moves the device's owed fasts for the marks it brings, and the tally's max-merge then takes the
 * account's counters, which already hold the same fast, without counting it twice.
 */
import { doc, onSnapshot, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { loadThreeMonthsOrThrow, ThreeMonthsState } from '@/services/threeMonths';
import { loadKazaTally, mergeRemoteKaza } from '@/services/kazaTracker';
import { mergeRemoteFastLog } from '@/services/fastLog';
import { KazaTally, normalizeKazaTally, stableJson } from '@/services/fastingKazaMerge';
import { onFastingKazaWrite } from '@/services/fastingKazaSignal';
import { onSignOutFlush } from '@/services/deviceAccount';
import { createSerialQueue } from '@/utils/serialQueue';

export interface FastingKazaDoc {
    fasting: ThreeMonthsState;
    kaza: KazaTally;
}

export const fastingKazaRef = (uid: string) => doc(db, 'users', uid, 'data', 'fastingKaza');

const parseDoc = (data: Partial<FastingKazaDoc>): FastingKazaDoc => ({
    fasting: { ...data.fasting, fasts: data.fasting?.fasts ?? {}, plans: data.fasting?.plans ?? {} },
    kaza: normalizeKazaTally(data.kaza),
});

// Snapshots and pushes one at a time, so a push never reads a half-merged device copy
const serial = createSerialQueue();

/**
 * Starts syncing for `uid` (null: signed out, nothing to do; the device copies stay as they are) and returns the
 * stop function. Nothing is sent before the account's copy has been read from the server and merged, so a device
 * copy never overwrites data it has not seen.
 */
export const startFastingKazaSync = (uid: string | null) => {
    if (!uid) return () => { };
    let active = true;
    let ready = false;
    // Whether the account's copy has been seen, to tell a deleted copy from one never made
    let seen = false;
    // What the account holds as far as this device knows, to skip sending the same thing back
    let remoteJson: string | null = null;

    const push = () => serial(async () => {
        if (!active || !ready) return;
        const [fasting, kaza] = await Promise.all([loadThreeMonthsOrThrow(), loadKazaTally()]);
        // JSON round trip: Firestore refuses undefined fields
        const next = JSON.parse(JSON.stringify({ fasting, kaza })) as FastingKazaDoc;
        const json = stableJson(next);
        if (json === remoteJson) return;
        remoteJson = json;
        await setDoc(fastingKazaRef(uid), next).catch(error => {
            remoteJson = null;
            console.error('Error syncing fasting log and kaza tracker:', error);
        });
    });

    const unsubscribe = onSnapshot(fastingKazaRef(uid), { includeMetadataChanges: true }, snapshot => {
        // A cached copy may be behind the server's; wait for the server before merging and sending
        if (snapshot.metadata.fromCache) return;
        // This device's own write on its way (a deletion is still looked at)
        if (snapshot.metadata.hasPendingWrites && snapshot.exists()) return;
        const remote = snapshot.exists() ? parseDoc(snapshot.data() as Partial<FastingKazaDoc>) : null;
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
            if (remote) {
                // The log first: its marks move the device's owed fasts, then the tallies merge
                await mergeRemoteFastLog(remote.fasting);
                await mergeRemoteKaza(remote.kaza);
            }
            ready = true;
        }).then(push).catch(error => console.error('Error merging fasting log and kaza tracker:', error));
    }, error => console.error('Error listening to fasting log and kaza tracker:', error));

    onFastingKazaWrite(() => { push().catch(() => { }); });

    const stopFlush = onSignOutFlush(async () => {
        await push();
        return active && ready && remoteJson !== null;
    });

    return () => {
        stopFlush();
        active = false;
        unsubscribe();
        onFastingKazaWrite(null);
    };
};
