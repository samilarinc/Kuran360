import { useState } from 'react';
import { Platform } from 'react-native';
import * as Updates from 'expo-updates';

/** Over-the-air updates run only in store builds that carry expo-updates (docs/ota-updates.md) */
export const APP_UPDATES_ENABLED = Platform.OS !== 'web' && Updates.isEnabled;

export type AppUpdateStatus = 'idle' | 'checking' | 'downloading' | 'upToDate' | 'error';

/**
 * The update the app downloaded in the background on launch (isUpdatePending), a manual check that downloads and
 * applies a newer one, and a restart into a downloaded one. Call only where APP_UPDATES_ENABLED.
 */
export const useAppUpdate = () => {
    const { isUpdatePending } = Updates.useUpdates();
    const [status, setStatus] = useState<AppUpdateStatus>('idle');

    const restart = () => Updates.reloadAsync();

    const checkAndApply = async () => {
        if (isUpdatePending) {
            await restart();
            return;
        }
        setStatus('checking');
        try {
            const { isAvailable } = await Updates.checkForUpdateAsync();
            if (!isAvailable) {
                setStatus('upToDate');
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
