import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { IS_DEV_APP } from '@/constants/appVariant';
import { HAS_SLOTS_NATIVE } from '@/constants/nativeFeatures';
import { useSettings } from '@/contexts/SettingsContext';
import { useRole } from '@/hooks/useRole';
import {
    TRAVEL_CHECK_INTERVAL_MS,
    checkTravelLocation,
    enableCumaSilence,
    findPrayerLocation,
    isTravelModeOn,
    markCumaSilenceOffered,
    shouldOfferCumaSilence,
    syncPrayerNotifications,
} from '@/services/prayerTimes';
import { syncLeafWidget } from '@/services/widgetCatalog';
import { syncVerseWidget } from '@/services/widgets';
import { syncWidgetSlots } from '@/services/widgetSlots';
import { followSlotTestLinks } from '@/services/widgetSlotShowcase';

/**
 * Background upkeep for prayer times while the app is open, wherever the user is:
 * - travel mode: switches the location when the device has moved (at most once an hour)
 * - the notifications (alerts and the ongoing one) and the home screen widgets: re-sent when the
 *   location or language changes, and on every return to the app so a new year's times reach them
 * - Cuma silence: offered once, on a Friday (Android)
 * - the verse widgets: re-sent when their settings, the favorite translation or the language change, and
 *   on every return to the app (a new verse pool every two weeks, the data once it is downloaded)
 * - the calendar leaf and daily card widgets: re-sent when their settings change
 * - the widget slots (dev app and testers): their designs are re-sent when the language changes
 */
export const PrayerTimesSync: React.FC = () => {
    const { settings, updateSettings } = useSettings();
    const { t, i18n } = useTranslation();
    const locationId = settings.prayerLocation?.id;
    const updateSettingsRef = useRef(updateSettings);
    updateSettingsRef.current = updateSettings;

    useEffect(() => {
        // Set when the location changes: a check still waiting for GPS must not undo a city picked meanwhile
        let cancelled = false;
        const checkTravel = () =>
            checkTravelLocation(locationId)
                .then(async moved => {
                    // Travel mode is turned off just after a city is picked by hand
                    if (moved && (await isTravelModeOn()) && !cancelled) {
                        updateSettingsRef.current({
                            prayerLocation: { id: moved.id, cityName: moved.cityName, districtName: moved.districtName || null },
                        });
                    }
                })
                .catch(error => console.warn('Travel mode location check failed:', error));

        const refreshNotification = () =>
            syncPrayerNotifications(findPrayerLocation(locationId), t, i18n.language)
                .catch(error => console.warn('Prayer notification refresh failed:', error));

        void checkTravel();
        void refreshNotification();
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            void checkTravel();
            void refreshNotification();
        });
        const timer = setInterval(checkTravel, TRAVEL_CHECK_INTERVAL_MS);
        return () => {
            cancelled = true;
            subscription.remove();
            clearInterval(timer);
        };
    }, [locationId, t, i18n.language]);

    // Asked once on the first Friday: a feature people look for at Cuma time but rarely find in the settings
    useEffect(() => {
        void shouldOfferCumaSilence().then(offer => {
            if (!offer) return;
            void markCumaSilenceOffered();
            Alert.alert(t('prayerNotifications.cumaSilenceOfferTitle'), undefined, [
                { text: t('prayerNotifications.later'), style: 'cancel' },
                {
                    text: t('prayerNotifications.cumaSilenceOfferButton'),
                    onPress: () => enableCumaSilence()
                        .then(() => syncPrayerNotifications(findPrayerLocation(locationId), t, i18n.language))
                        .catch(error => console.warn('Enabling Cuma silence failed:', error)),
                },
            ]);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const { widgetVerseMode, widgetVerseMealOnly, favoriteTranslation } = settings;
    const { surah: fixedSurah, verse: fixedVerse } = settings.widgetFixedVerse;
    useEffect(() => {
        const refreshVerses = () =>
            syncVerseWidget({ mode: widgetVerseMode, fixedVerse: { surah: fixedSurah, verse: fixedVerse }, translation: favoriteTranslation, mealOnly: widgetVerseMealOnly }, t)
                .catch(error => console.warn('Verse widget refresh failed:', error));

        void refreshVerses();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') void refreshVerses();
        });
        return () => subscription.remove();
    }, [widgetVerseMode, widgetVerseMealOnly, fixedSurah, fixedVerse, favoriteTranslation, t, i18n.language]);

    const { widgetLeafStyle, widgetCard, widgetLeafTearByHand } = settings;
    useEffect(() => {
        syncLeafWidget({ style: widgetLeafStyle, card: widgetCard, tearByHand: widgetLeafTearByHand })
            .catch(error => console.warn('Calendar leaf widget refresh failed:', error));
    }, [widgetLeafStyle, widgetCard, widgetLeafTearByHand]);

    const { isTester } = useRole();
    useEffect(() => {
        const synced = syncWidgetSlots(isTester, t).catch(error => console.warn('Widget slots refresh failed:', error));
        return IS_DEV_APP && HAS_SLOTS_NATIVE ? followSlotTestLinks(synced, t) : undefined;
    }, [isTester, t, i18n.language]);

    return null;
};
