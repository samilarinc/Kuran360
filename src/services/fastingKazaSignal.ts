/**
 * Tells the account sync (fastingKazaSync.ts) that the device's fasting log or kaza tracker was written, without the
 * storage modules importing Firestore.
 */
let handler: (() => void) | null = null;

export const onFastingKazaWrite = (next: (() => void) | null) => {
    handler = next;
};

export const notifyFastingKazaWrite = () => handler?.();
