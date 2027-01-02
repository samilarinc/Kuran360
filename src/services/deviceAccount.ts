/**
 * Whose data the device copies hold. The synced stores (fasting log, kaza, personal hatims, my verses, bookmarks, last read,
 * talks) keep a working copy on the device without saying whose it is, so on a shared device the next account to sign
 * in would show it and take it over.
 *
 * - Signing in marks the copies as that account's. Data made while signed out has no owner and joins the first account.
 * - Signing out removes them once everything has reached the account. Offline they stay, still marked as its own.
 * - Another account signing in removes what the previous one left.
 *
 * Copies also live in memory (stores, contexts, Firestore's cache), so they are removed at app start, before anything
 * reads them: the wipe is noted down and the app restarts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { clearIndexedDbPersistence, waitForPendingWrites } from '@/services/firestore';
import { db } from '@/services/firebase';

const OWNER_KEY = 'account.deviceOwner';
/** Settings stay on the device after signing out (theme, prayer alerts); this says whose they were */
const SETTINGS_OWNER_KEY = 'account.settingsOwner';
const WIPE_KEY = 'account.pendingWipe';
const CLEAR_CACHE_KEY = 'account.pendingCacheClear';

const KAZA_KEY = 'kaza.tracker.v1';
const PRIVATE_KEYS = [
    'quran_app_last_read',
    'quran_app_bookmarks',
    'quranPageLastPage',
    'personalHatims.v1',
    'personalHatims.deleted.v1',
    'myVerses.v1',
    'threeMonths.v1',
    'talks.v1',
    'userData.copy.v1',
    'userData.pending.v1',
    'mcpLink.v1',
];
const SETTINGS_KEYS = ['quran_app_settings', 'quran_app_prayer_location', 'quran_app_settings_pending'];

/** How long signing out waits for the last changes to reach the account */
const FLUSH_TIMEOUT_MS = 4000;

interface PendingWipe {
    settings: boolean;
    /** Who owns the device copies, and the settings, after the wipe */
    owner: string | null;
    settingsOwner: string | null;
}

const setOrRemove = (key: string, value: string | null) =>
    value ? AsyncStorage.setItem(key, value) : AsyncStorage.removeItem(key);

/** Empties the kaza tracker but keeps which notification answers it has counted, or the next account would get them again */
const wipeKaza = async () => {
    const raw = await AsyncStorage.getItem(KAZA_KEY);
    if (!raw) return;
    const imported = JSON.parse(raw)?.imported;
    await AsyncStorage.setItem(KAZA_KEY, JSON.stringify({ owed: {}, madeUp: {}, imported: Array.isArray(imported) ? imported : [] }));
};

/** Removes what a sign-out or account change left to remove; called at app start before any provider loads */
export const applyPendingWipe = async (): Promise<void> => {
    try {
        const raw = await AsyncStorage.getItem(WIPE_KEY);
        if (raw) {
            const wipe = JSON.parse(raw) as PendingWipe;
            await wipeKaza().catch(() => AsyncStorage.removeItem(KAZA_KEY));
            await AsyncStorage.multiRemove(wipe.settings ? [...PRIVATE_KEYS, ...SETTINGS_KEYS] : PRIVATE_KEYS);
            await setOrRemove(OWNER_KEY, wipe.owner);
            await setOrRemove(SETTINGS_OWNER_KEY, wipe.settingsOwner);
            await AsyncStorage.removeItem(WIPE_KEY);
        }
        if (Platform.OS === 'web' && await AsyncStorage.getItem(CLEAR_CACHE_KEY)) {
            // Refused while another tab uses it; the note stays and the next start tries again
            await clearIndexedDbPersistence(db);
            await AsyncStorage.removeItem(CLEAR_CACHE_KEY);
        }
    } catch (error) {
        console.warn('Could not remove the previous account\'s data:', error);
    }
};

const noteWipe = async (wipe: PendingWipe) => {
    await AsyncStorage.setItem(WIPE_KEY, JSON.stringify(wipe));
    await AsyncStorage.setItem(CLEAR_CACHE_KEY, '1');
};

/**
 * Marks the device copies as `uid`'s, before anything syncs them. False when they belong to another account: they are
 * noted for removal and the app must restart.
 */
export const claimDevice = async (uid: string): Promise<boolean> => {
    const [owner, settingsOwner] = await Promise.all([AsyncStorage.getItem(OWNER_KEY), AsyncStorage.getItem(SETTINGS_OWNER_KEY)]);
    if (owner && owner !== uid) {
        await noteWipe({ settings: true, owner: uid, settingsOwner: uid });
        return false;
    }
    if (settingsOwner && settingsOwner !== uid) await AsyncStorage.multiRemove(SETTINGS_KEYS);
    if (owner !== uid) await AsyncStorage.setItem(OWNER_KEY, uid);
    if (settingsOwner !== uid) await AsyncStorage.setItem(SETTINGS_OWNER_KEY, uid);
    return true;
};

/** A prayer location picked while signed out is this device's own, not the last account's */
export const releaseSettings = () => AsyncStorage.removeItem(SETTINGS_OWNER_KEY);

type Flush = () => Promise<boolean>;
const flushes = new Set<Flush>();

/** Registers a sync's last push before signing out; it resolves to whether the account now holds everything */
export const onSignOutFlush = (flush: Flush) => {
    flushes.add(flush);
    return () => { flushes.delete(flush); };
};

/** Sends what is left to the account. True when it all arrived, so the device copies can go. */
export const flushBeforeSignOut = async (): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), FLUSH_TIMEOUT_MS); });
    const sent = (async () => {
        const results = await Promise.all([...flushes].map(flush => flush()));
        await waitForPendingWrites(db);
        return results.every(Boolean);
    })().catch(() => false);
    const result = await Promise.race([sent, timeout]);
    clearTimeout(timer);
    return result;
};

/** Notes the signed-out account's copies for removal at the next start */
export const noteSignOutWipe = (uid: string) => noteWipe({ settings: false, owner: null, settingsOwner: uid });
