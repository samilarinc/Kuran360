import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useUserData } from '@/contexts/UserDataContext';
import { isAndroidAutoAvailable, syncAndroidAutoMeal, syncAndroidAutoState, subscribeAndroidAutoPlayback, takeAndroidAutoChanges } from '@/services/androidAuto';

const MEAL_RETRY_MS = 20000;

/**
 * Keeps Android Auto (modules/android-auto) in step with the app: the reciter, speed, play mode and
 * language are sent when they change, the translation under the verse when the favorite changes, and
 * what was picked in the car is taken over when the app comes to the foreground or the car reports a change.
 */
export const AndroidAutoSync: React.FC = () => {
    const { settings, updateSettings, availableReciters } = useSettings();
    const { t, i18n } = useTranslation();
    const { bookmarks } = useUserData();
    const { selectedReciter, playbackRate, audioPlayMode, favoriteTranslation } = settings;
    const updateSettingsRef = useRef(updateSettings);
    updateSettingsRef.current = updateSettings;

    useEffect(() => {
        if (!isAndroidAutoAvailable) return;
        const takeCarChanges = () => {
            const changes = takeAndroidAutoChanges();
            const update: Partial<typeof settings> = {};
            if (changes.reciterId) update.selectedReciter = changes.reciterId;
            if (changes.speed) update.playbackRate = changes.speed;
            if (changes.mode) update.audioPlayMode = changes.mode;
            if (Object.keys(update).length > 0) updateSettingsRef.current(update);
        };
        // Before sending the state back, so a change made in the car isn't overwritten by the old value
        takeCarChanges();
        syncAndroidAutoState({ reciters: availableReciters, reciterId: selectedReciter, speed: playbackRate, mode: audioPlayMode, bookmarks }, t)
            .catch(error => console.warn('Android Auto sync failed:', error));
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') takeCarChanges();
        });
        // The car reports its playback, and a setting picked there, while the app is open too
        const unsubscribeCar = subscribeAndroidAutoPlayback(() => takeCarChanges());
        return () => {
            subscription.remove();
            unsubscribeCar();
        };
    }, [selectedReciter, playbackRate, audioPlayMode, availableReciters, bookmarks, t, i18n.language]);

    useEffect(() => {
        if (!isAndroidAutoAvailable) return;
        let done = false;
        let running = false;
        const sync = () => {
            if (done || running) return;
            running = true;
            syncAndroidAutoMeal(favoriteTranslation)
                .then(synced => { done = synced; })
                .catch(error => console.warn('Android Auto meal sync failed:', error))
                .finally(() => { running = false; });
        };
        sync();
        // The Quran data may still be downloading: try again until it is there
        const timer = setInterval(sync, MEAL_RETRY_MS);
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') sync();
        });
        return () => {
            clearInterval(timer);
            subscription.remove();
        };
    }, [favoriteTranslation]);

    return null;
};
