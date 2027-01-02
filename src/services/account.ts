import { collection, deleteDoc, doc, getDocs, query, where } from '@/services/firestore';
import { db } from '@/services/firebase';
import { deleteAuthorKeys } from '@/services/authorKeys';
import { deleteMyMosqueReviews } from '@/services/mosqueReviews';
import { deleteMcpLinkWithAccount } from '@/services/mcpLink';
import { leaveSadirvans } from '@/services/sadirvan';

const HATIMS_COLLECTION = 'hatims';

/**
 * Deletes everything stored for a user before their auth account is removed (App Store guideline 5.1.1(v)):
 * profile, synced data and settings, activity log, received dua requests, the hatims they created, their mosque
 * comments and all their ratings, their role, what they answered as a tester and their link for AI apps. Şadırvans they
 * added stay, without their id.
 * Bug reports stay (only the admin may delete them) and parts claimed in others' hatims keep the name shown there.
 * Call setDeletingAccount(true) first, or the running syncs send the data back.
 */
export const deleteUserData = async (uid: string): Promise<void> => {
    const requests = await getDocs(collection(db, 'users', uid, 'duaRequests'));
    const activity = await getDocs(collection(db, 'users', uid, 'activity'));
    const hatims = await getDocs(query(collection(db, HATIMS_COLLECTION), where('creatorId', '==', uid)));
    await Promise.all([leaveSadirvans(uid), deleteMyMosqueReviews(uid), deleteMcpLinkWithAccount(uid)]);
    await deleteAuthorKeys(uid);
    await Promise.all([
        ...requests.docs.map(d => deleteDoc(d.ref)),
        ...activity.docs.map(d => deleteDoc(d.ref)),
        ...hatims.docs.map(d => deleteDoc(d.ref)),
        deleteDoc(doc(db, 'testResults', uid)),
        deleteDoc(doc(db, 'testerRequests', uid)),
        deleteDoc(doc(db, 'roles', uid)),
        deleteDoc(doc(db, 'users', uid, 'data', 'userData')),
        deleteDoc(doc(db, 'users', uid, 'data', 'talks')),
        deleteDoc(doc(db, 'users', uid, 'data', 'fastingKaza')),
        deleteDoc(doc(db, 'users', uid, 'data', 'personalHatims')),
        deleteDoc(doc(db, 'users', uid, 'data', 'myVerses')),
        deleteDoc(doc(db, 'users', uid, 'meta', 'settings')),
        deleteDoc(doc(db, 'users', uid, 'profile', 'info')),
        deleteDoc(doc(db, 'users', uid, 'profile', 'public')),
    ]);
    await deleteDoc(doc(db, 'users', uid));
};
