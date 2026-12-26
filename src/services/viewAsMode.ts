/**
 * Admin "view as": the app runs as another user, like a fresh device signed in to their account, read-only.
 *
 * Starting or ending it saves the target and restarts the app, so no screen or store keeps the other side's data in
 * memory. While it is on (decided once, at start, before anything loads):
 *   - useAuth().user is the viewed user, so every screen reads their account (the real sign-in stays the admin's,
 *     whose rules may read any user's data);
 *   - Firestore writes do nothing (services/firestore.ts);
 *   - the device's own user data (settings, bookmarks, kaza, hatims, notes...) is hidden and every change to it stays
 *     in memory, so the admin's device copies are untouched; infrastructure keys (sign-in, downloads) pass through.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ViewAsTarget = { uid: string; name: string };

const TARGET_KEY = 'admin.viewAs';

/** Keys holding the user's own data on the device: read as empty and written only in memory while viewing */
const USER_DATA_KEYS = new Set([
    'quran_app_settings',
    'quran_app_prayer_location',
    'quran_app_last_read',
    'quran_app_bookmarks',
    'quran_app_settings_pending',
    'userData.copy.v1',
    'userData.pending.v1',
    'quranPageLastPage',
    'quran_search_history',
    'zakat.inputs.v1',
    'prayerTimes.travelMode',
    'prayerTimes.travelLastCheck.v2',
    'prayerTimes.notificationSettings',
    'personalHatims.v1',
    'personalHatims.deleted.v1',
    'myVerses.v1',
    '@umrah_progress',
    '@umrah_checklist',
    'memorization_session',
    'zikirmatik.v1',
    'moderation.blockedUsers',
    'moderation.communityRulesAccepted',
    'menu.toolUsage.v1',
    'kaza.tracker.v1',
    'talks.v1',
    'threeMonths.v1',
    'hijri-cal-notes',
    'hijri-cal-view',
    'siyer.viewMode',
    'verseFinder.selectedModel',
    'randomVerse',
    // @msarinc/ui ThemeProvider's saved preference
    'theme',
]);

let target: ViewAsTarget | null = null;

export const getViewAsTarget = (): ViewAsTarget | null => target;
export const isViewAsActive = (): boolean => target !== null;

// Loaded on use: this module sits under every Firestore import, plain unit tests included
export const restartApp = async () => {
    const { DevSettings, Platform } = require('react-native') as typeof import('react-native');
    const Updates = require('expo-updates') as typeof import('expo-updates');
    if (Platform.OS === 'web') {
        (globalThis as any).location?.reload();
        return;
    }
    try {
        await Updates.reloadAsync();
    } catch {
        // Development builds without expo-updates
        DevSettings.reload();
    }
};

/** Puts the device's user-data keys behind an in-memory copy (called once, when view-as is on) */
const shieldUserData = () => {
    const memory = new Map<string, string | null>();
    const bind = <K extends keyof typeof AsyncStorage>(name: K) => (AsyncStorage[name] as any).bind(AsyncStorage);
    const raw = { getItem: bind('getItem'), setItem: bind('setItem'), removeItem: bind('removeItem'), mergeItem: bind('mergeItem') };
    const hidden = (key: string) => USER_DATA_KEYS.has(key);
    const store = AsyncStorage as any;

    store.getItem = async (key: string) => (hidden(key) ? memory.get(key) ?? null : raw.getItem(key));
    store.setItem = async (key: string, value: string) => (hidden(key) ? void memory.set(key, value) : raw.setItem(key, value));
    store.removeItem = async (key: string) => (hidden(key) ? void memory.set(key, null) : raw.removeItem(key));
    store.mergeItem = async (key: string, value: string) => {
        if (!hidden(key)) return raw.mergeItem(key, value);
        const current = memory.get(key);
        memory.set(key, JSON.stringify({ ...(current ? JSON.parse(current) : {}), ...JSON.parse(value) }));
    };
    store.multiGet = async (keys: readonly string[]) => Promise.all(keys.map(async (key) => [key, await store.getItem(key)] as [string, string | null]));
    store.multiSet = async (pairs: readonly [string, string][]) => { await Promise.all(pairs.map(([key, value]) => store.setItem(key, value))); };
    store.multiRemove = async (keys: readonly string[]) => { await Promise.all(keys.map((key) => store.removeItem(key))); };
    store.clear = async () => memory.clear();
};

/** Reads the saved target once at app start, before any provider loads; turns the shield on when there is one */
export const initViewAsMode = async (): Promise<void> => {
    try {
        const saved = await AsyncStorage.getItem(TARGET_KEY);
        const parsed = saved ? (JSON.parse(saved) as ViewAsTarget) : null;
        if (parsed?.uid) {
            target = parsed;
            shieldUserData();
        }
    } catch (error) {
        console.error('Error reading view-as target:', error);
    }
};

export const enterViewAs = async (next: ViewAsTarget) => {
    await AsyncStorage.setItem(TARGET_KEY, JSON.stringify(next));
    await restartApp();
};

/** Forgets the viewed user without restarting: after a crash their data must not load again at the next start */
export const forgetViewAs = () => AsyncStorage.removeItem(TARGET_KEY);

/** Also used when the saved target is not allowed (the signed-in account is not the admin) */
export const exitViewAs = async () => {
    await AsyncStorage.removeItem(TARGET_KEY);
    await restartApp();
};
