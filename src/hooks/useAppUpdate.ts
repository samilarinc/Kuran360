import { useState } from 'react';
import { Linking, Platform } from 'react-native';
import * as Updates from 'expo-updates';

/** Over-the-air updates run only in store builds that carry expo-updates (docs/ota-updates.md) */
export const APP_UPDATES_ENABLED = Platform.OS !== 'web' && Updates.isEnabled;

export type AppUpdateStatus = 'idle' | 'checking' | 'downloading' | 'upToDate' | 'storeAvailable' | 'error';

/**
 * The native builds released to the store, oldest first, by runtime version (the fingerprint of their native code).
 * Kept in public/app-versions.json and served from the live site; add a build's runtime once the store has approved it.
 */
const STORE_VERSIONS_URL = 'https://kuran360.com/app-versions.json';

/**
 * The store link when the store has a newer native build than this one. Over-the-air updates only reach builds
 * with the same native code, so such a build needs the store. A runtime missing from the list may be newer than
 * the list, so it is never asked to update.
 */
const findStoreUpdate = async (): Promise<string | null> => {
    const response = await fetch(`${STORE_VERSIONS_URL}?t=${Date.now()}`);
    if (!response.ok) return null;
    const platform = (await response.json())?.[Platform.OS];
    const runtimes: string[] = platform?.runtimes ?? [];
    const index = runtimes.indexOf(Updates.runtimeVersion ?? '');
    return index >= 0 && index < runtimes.length - 1 ? platform.storeUrl ?? null : null;
};

/**
 * The update the app downloaded in the background on launch (isUpdatePending), a manual check that downloads and
 * applies a newer one (or, with none, finds a newer build in the store and opens it on the next press), and a
 * restart into a downloaded one. Call only where APP_UPDATES_ENABLED.
 */
export const useAppUpdate = () => {
    const { isUpdatePending } = Updates.useUpdates();
    const [status, setStatus] = useState<AppUpdateStatus>('idle');
    const [storeUrl, setStoreUrl] = useState<string | null>(null);

    const restart = () => Updates.reloadAsync();

    const checkAndApply = async () => {
        try {
            if (isUpdatePending) {
                await restart();
                return;
            }
            if (storeUrl) {
                await Linking.openURL(storeUrl);
                return;
            }
            setStatus('checking');
            const { isAvailable } = await Updates.checkForUpdateAsync();
            if (!isAvailable) {
                const store = await findStoreUpdate().catch(() => null);
                setStoreUrl(store);
                setStatus(store ? 'storeAvailable' : 'upToDate');
                return;
            }
            setStatus('downloading');
            await Updates.fetchUpdateAsync();
            await restart();
        } catch (error) {
            console.error('Error checking for an app update:', error);
            setStatus('error');
        }
    };

    return { isUpdatePending, status, checkAndApply, restart };
};
