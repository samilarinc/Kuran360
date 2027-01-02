import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { IS_DEV_APP } from '@/constants/appVariant';
import { HAS_SLOTS_NATIVE } from '@/constants/nativeFeatures';
import { useSettings } from '@/contexts/SettingsContext';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { prayerLocationSetting } from '@/services/prayerPlace';
import {
    PrayerLocation,
    TRAVEL_CHECK_INTERVAL_MS,
    checkTravelLocation,
    enableCumaSilence,
    followAbroad,
    isTravelModeOn,
    markCumaSilenceOffered,
    markFollowAsked,
    mustAskToFollow,
    shouldOfferCumaSilence,
    syncPrayerNotifications,
} from '@/services/prayerTimes';
import { syncLeafWidget } from '@/services/widgetCatalog';
import { syncVerseWidget } from '@/services/widgets';
import { syncWidgetSlots } from '@/services/widgetSlots';
import { followSlotTestLinks } from '@/services/widgetSlotShowcase';

/** Builds without HAS_INSTANTS_NATIVE read the times by the phone's clock */
const ZONE_CHECK_INTERVAL_MS = 60_000;

/**
 * Background upkeep for prayer times while the app is open, wherever the user is:
 * - travel mode: switches the location when the device has moved (at most once an hour); asks before it first leaves Türkiye
 * - the notifications (alerts and the ongoing one) and the home screen widgets: re-sent when the
 *   location, method or language changes, when the phone's time zone does, and on every return to the app so a new
 *   year's times reach them
 * - Cuma silence: offered once, on a Friday (Android)
 * - the verse widgets: re-sent when their settings, the favorite translation or the language change, and
 *   on every return to the app (a new verse pool every two weeks, the data once it is downloaded)
 * - the calendar leaf and daily card widgets: re-sent when their settings change
 * - the widget slots (dev app only): their designs are re-sent when the language changes
 */
export const PrayerTimesSync: React.FC = () => {
    const { settings, updateSettings } = useSettings();
    const { t, i18n } = useTranslation();
    const location = usePrayerLocation();
    const moveTo = useRef((_: PrayerLocation) => { });
    moveTo.current = moved => updateSettings({ prayerLocation: prayerLocationSetting(moved, settings.prayerLocation) });
    /** The country of the last question: two checks at once must not both ask */
    const askedAbout = useRef('');
    const latest = useRef(location);
    latest.current = location;

    useEffect(() => {
        // A check still waiting for GPS or for an answer must not undo a city picked meanwhile
        const isStillChosen = () => latest.current.id === location.id;
        const follow = async (moved: PrayerLocation) => {
            const mustAsk = await mustAskToFollow(location, moved);
            if (!isStillChosen()) return;
            if (!mustAsk) {
                moveTo.current(moved);
                return;
            }
            if (askedAbout.current === moved.country) return;
            askedAbout.current = moved.country;
            await markFollowAsked(moved.country);
            Alert.alert(t('prayerNotifications.followAbroadTitle', { place: moved.cityName }), t('prayerNotifications.followAbroadMessage'), [
                { text: t('prayerNotifications.followAbroadNo'), style: 'cancel' },
                {
                    text: t('prayerNotifications.followAbroadYes'),
                    onPress: () => {
                        void followAbroad();
                        if (isStillChosen()) moveTo.current(moved);
                    },
                },
            ]);
        };
        const checkTravel = () =>
            checkTravelLocation(location)
                .then(async moved => {
                    // Travel mode is turned off just after a city is picked by hand
                    if (moved && (await isTravelModeOn())) await follow(moved);
                })
                .catch(error => console.warn('Travel mode location check failed:', error));

        const refreshNotification = () =>
            syncPrayerNotifications(location, t, i18n.language)
                .catch(error => console.warn('Prayer notification refresh failed:', error));

        void checkTravel();
        void refreshNotification();
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            void checkTravel();
            void refreshNotification();
        });
        const timer = setInterval(checkTravel, TRAVEL_CHECK_INTERVAL_MS);
        let phoneOffset = new Date().getTimezoneOffset();
        const zoneTimer = setInterval(() => {
            const offset = new Date().getTimezoneOffset();
            if (offset === phoneOffset) return;
            phoneOffset = offset;
            void refreshNotification();
        }, ZONE_CHECK_INTERVAL_MS);
        return () => {
            subscription.remove();
            clearInterval(timer);
            clearInterval(zoneTimer);
        };
    }, [location, t, i18n.language]);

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
                        .then(() => syncPrayerNotifications(location, t, i18n.language))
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

    useEffect(() => {
        const synced = syncWidgetSlots(t).catch(error => console.warn('Widget slots refresh failed:', error));
        return IS_DEV_APP && HAS_SLOTS_NATIVE ? followSlotTestLinks(synced, t) : undefined;
    }, [t, i18n.language]);

    return null;
};
