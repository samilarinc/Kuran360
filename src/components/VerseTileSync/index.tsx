import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useDownloadFinished } from '@/services/downloads';
import { isVerseTileAvailable, syncVerseTile } from '@/services/verseTile';

/**
 * Keeps the files of the Verse Shazam tile in step with the app: when the favorite translation or the language
 * changes, a download ends, and on leaving the app, where another model may have been picked.
 */
export const VerseTileSync: React.FC = () => {
    const { settings: { favoriteTranslation } } = useSettings();
    const { t, i18n } = useTranslation();

    const refresh = useCallback(() => {
        syncVerseTile(favoriteTranslation, t).catch(error => console.warn('Verse tile sync failed:', error));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [favoriteTranslation, t, i18n.language]);

    useDownloadFinished(refresh);
    useEffect(() => {
        if (!isVerseTileAvailable) return;
        refresh();
        const subscription = AppState.addEventListener('change', refresh);
        return () => subscription.remove();
    }, [refresh]);

    return null;
};
