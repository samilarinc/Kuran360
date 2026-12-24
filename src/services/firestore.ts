/**
 * The app's Firestore functions: firebase/firestore as is, except that writes do nothing while an admin views the app
 * as another user (services/viewAsMode.ts). Import Firestore from here, not from 'firebase/firestore'.
 */
import * as fs from 'firebase/firestore';
import { isViewAsActive } from '@/services/viewAsMode';

export * from 'firebase/firestore';

const skipped = (name: string) => console.info(`View as: ${name} skipped (read-only)`);

// While an account is being deleted its data must not be sent back by a sync that still runs
let deletingAccount = false;
export const setDeletingAccount = (deleting: boolean) => { deletingAccount = deleting; };
const writesUserData = (reference: { path: string }) => deletingAccount && reference.path.startsWith('users/');

export const setDoc: typeof fs.setDoc = ((...args: Parameters<typeof fs.setDoc>) => {
    if (isViewAsActive()) { skipped('setDoc'); return Promise.resolve(); }
    if (writesUserData(args[0])) return Promise.resolve();
    return (fs.setDoc as any)(...args);
}) as typeof fs.setDoc;

export const updateDoc: typeof fs.updateDoc = ((...args: Parameters<typeof fs.updateDoc>) => {
    if (isViewAsActive()) { skipped('updateDoc'); return Promise.resolve(); }
    if (writesUserData(args[0])) return Promise.resolve();
    return (fs.updateDoc as any)(...args);
}) as typeof fs.updateDoc;

export const deleteDoc: typeof fs.deleteDoc = (reference) => {
    if (isViewAsActive()) { skipped('deleteDoc'); return Promise.resolve(); }
    return fs.deleteDoc(reference);
};

// A new id is still made, so callers that use it keep working
export const addDoc: typeof fs.addDoc = (reference, data) => {
    if (isViewAsActive()) { skipped('addDoc'); return Promise.resolve(fs.doc(reference)) as any; }
    return fs.addDoc(reference, data);
};

export const writeBatch: typeof fs.writeBatch = (firestore) => {
    const batch = fs.writeBatch(firestore);
    if (!isViewAsActive()) return batch;
    batch.commit = () => { skipped('writeBatch'); return Promise.resolve(); };
    return batch;
};

// Transactions write; refused so the caller shows its usual error
export const runTransaction: typeof fs.runTransaction = (firestore, updateFunction, options) => {
    if (isViewAsActive()) return Promise.reject(new Error('View as: read-only'));
    return fs.runTransaction(firestore, updateFunction, options);
};
