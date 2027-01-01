import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LocateFixed, MapPin, Settings } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { ProgressBar } from '@/components/ProgressBar';
import { PrayerLocationPicker } from '@/components/PrayerLocationPicker';
import { PRAYER_ICONS } from '@/constants/prayerIcons';
import { PrayerTime } from '@/types';
import {
    PRAYER_KEYS,
    PrayerLocation,
    PrayerStatus,
    dataYear,
    detectPrayerLocation,
    fetchPrayerTimes,
    findPrayerDay,
    findPrayerLocation,
    formatCountdown,
    formatLocationName,
    formatPrayerDate,
    getNotificationSettings,
    getPrayerStatus,
    isPrayerNotificationSupported,
    setTravelMode,
} from '@/services/prayerTimes';
import { fastingCountdownKind, isFastingDay } from '@/utils/fasting';
import { createStyles } from './PrayerTimesScreen.styles';
import { guideTarget } from '@/services/guide';


/** "05:09", comparable as a string with the data's times */
const toHHMM = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/** Ticks every second on its own so the rest of the screen doesn't re-render with it. */
const Countdown: React.FC<{ status: PrayerStatus; label: string }> = ({ status, label }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    const start = status.currentAt.getTime();
    const end = status.nextAt.getTime();
    const progress = ((now - start) / (end - start)) * 100;
    const currentKey = PRAYER_KEYS[status.currentIndex];
    const nextKey = PRAYER_KEYS[status.nextIndex];

    return (
        <View style={styles.countdownBlock}>
            <Text style={styles.countdownLabel}>{label}</Text>
            <Text style={styles.countdown}>{formatCountdown(end - now)}</Text>
            <ProgressBar progress={progress} height={6} trackColor="rgba(255,255,255,0.25)" fillColor="#FFF" style={styles.heroProgress} />
            <View style={styles.heroProgressLabels}>
                <Text style={styles.heroProgressText}>{t(`prayerTimesScreen.prayers.${currentKey}`)} {toHHMM(status.currentAt)}</Text>
                <Text style={styles.heroProgressText}>{t(`prayerTimesScreen.prayers.${nextKey}`)} {toHHMM(status.nextAt)}</Text>
            </View>
        </View>
    );
};

export const PrayerTimesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const [times, setTimes] = useState<PrayerTime[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [now, setNow] = useState(new Date());
    const [locating, setLocating] = useState(false);
    const [showLocationPicker, setShowLocationPicker] = useState(false);
    // Fasting mode lives in the notification settings, which may change while this screen is open below them
    const [fastingMode, setFastingMode] = useState(false);

    const location = findPrayerLocation(settings.prayerLocation?.id);

    const loadTimes = useCallback(async () => {
        setLoadFailed(false);
        try {
            setTimes(await fetchPrayerTimes(location));
        } catch (error) {
            console.error('Error loading prayer times:', error);
            setLoadFailed(true);
        }
    }, [location]);

    // Again on a new day: the year may have turned (or its data been published) while the screen stayed open
    const dayKey = now.toDateString();
    useEffect(() => {
        void loadTimes();
    }, [loadTimes, dayKey]);

    // The current/next prayer only changes at prayer times; the countdown ticks on its own
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 15000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const load = () => getNotificationSettings().then(saved => setFastingMode(saved.fasting.mode)).catch(() => { });
        void load();
        return navigation.addListener?.('focus', load);
    }, [navigation]);

    const status = useMemo(() => (times ? getPrayerStatus(times, now) : null), [times, now]);

    // Moves on the moment the next prayer time comes, instead of up to 15 s later with the countdown stuck at zero
    const nextAtMs = status?.nextAt.getTime();
    useEffect(() => {
        if (nextAtMs === undefined) return;
        const timer = setTimeout(() => setNow(new Date()), Math.max(0, nextAtMs - Date.now()) + 250);
        return () => clearTimeout(timer);
    }, [nextAtMs]);
    // On a fasting day the countdown to imsak and akşam reads sahur and iftar (the day counted down to decides)
    const fastingKind = status && times
        ? fastingCountdownKind(status.nextIndex, isFastingDay(findPrayerDay(times, status.nextAt)?.hicri, fastingMode))
        : null;
    const countdownLabel = !status ? ''
        : fastingKind === 'iftar' ? t('prayerTimesScreen.untilIftar')
            : fastingKind === 'sahur' ? t('prayerTimesScreen.untilSahur')
                : t('prayerTimesScreen.timeRemaining', { label: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[status.nextIndex]}`) });

    const selectLocation = (selected: PrayerLocation) => {
        updateSettings({
            prayerLocation: { id: selected.id, cityName: selected.cityName, districtName: selected.districtName || null },
        });
        setShowLocationPicker(false);
    };

    const showLocationNotFound = () =>
        Alert.alert(t('prayerTimesScreen.locationNotFoundTitle'), t('prayerTimesScreen.locationNotFoundMessage'));

    const showPermissionDenied = () =>
        Alert.alert(t('prayerTimesScreen.permissionDeniedTitle'), t('prayerTimesScreen.permissionDeniedMessage'));

    /** Detects the location and switches to it */
    const locate = async () => {
        setLocating(true);
        try {
            const result = await detectPrayerLocation();
            if (result.status === 'denied') showPermissionDenied();
            else if (result.status === 'notFound') showLocationNotFound();
            else selectLocation(result.location);
        } catch (error) {
            console.error('Error getting location:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerTimesScreen.locationErrorMessage'));
        } finally {
            setLocating(false);
        }
    };

    if (!times && !loadFailed) {
        return <LoadingView />;
    }

    const today = status?.today;
    // Times missing, or only approximated from last year's data: offer to load them again
    const needsRetry = times ? !today || dataYear(times) < now.getFullYear() : loadFailed;

    return (
        <View style={common.container}>
            <AppHeader
                title={t('screenTitles.prayerTimes')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" contentContainerStyle={[common.pMd, common.pbXl]}>
                <View style={styles.hero}>
                    <View style={styles.heroTopRow}>
                        <TouchableOpacity
                            ref={guideTarget('prayer-times-location')}
                            style={styles.locationButton}
                            onPress={() => setShowLocationPicker(true)}
                            accessibilityLabel={t('prayerTimesScreen.changeLocation')}
                        >
                            <MapPin size={18} color={theme.headerText} />
                            <Text style={styles.locationName} numberOfLines={1}>
                                {formatLocationName(location)}
                            </Text>
                            <Ionicons name="chevron-down" size={16} color="rgba(255,255,255,0.8)" />
                        </TouchableOpacity>
                        <View ref={guideTarget('prayer-times-actions')} collapsable={false} style={common.rowGap}>
                            <AppButton
                                onPress={locate}
                                variant="translucent"
                                shape="circle"
                                size="small"
                                disabled={locating}
                                icon={locating ? <ActivityIndicator size="small" color={theme.headerText} /> : <LocateFixed size={20} color={theme.headerText} />}
                            />
                            {/* Prayer time notifications need the native module (modules/prayer-notification): Android and iOS */}
                            {isPrayerNotificationSupported() && (
                                <AppButton
                                    onPress={() => navigation.navigate('PrayerNotificationSettings')}
                                    variant="translucent"
                                    shape="circle"
                                    size="small"
                                    icon={<Settings size={20} color={theme.headerText} />}
                                />
                            )}
                        </View>
                    </View>
                    <Text style={styles.dateText}>{formatPrayerDate(now, i18n.language)}</Text>
                    {today && <Text style={styles.hicriText}>{today.hicri}</Text>}

                    {status && <Countdown status={status} label={countdownLabel} />}
                </View>

                {needsRetry && (
                    <View style={[common.card, common.center]}>
                        <Text style={[common.text, common.textCenter, common.mbMd]}>{t('prayerTimesScreen.loadErrorMessage')}</Text>
                        <AppButton title={t('prayerTimesScreen.retry')} onPress={loadTimes} />
                    </View>
                )}

                {today && status && (
                    <View style={styles.timesCard}>
                        {PRAYER_KEYS.map((key, index) => {
                            const Icon = PRAYER_ICONS[index];
                            const isCurrent = index === status.currentIndex;
                            const isPast = !isCurrent && today[key] <= toHHMM(now);
                            const isNext = index === status.nextIndex && !isPast;
                            return (
                                <View
                                    key={key}
                                    style={[styles.timeRow, index === PRAYER_KEYS.length - 1 && styles.timeRowLast, isCurrent && styles.currentTimeRow, isPast && common.disabled]}
                                >
                                    <View style={[styles.timeIcon, { backgroundColor: theme.prayerColors[index] + '1F' }]}>
                                        <Icon size={20} color={theme.prayerColors[index]} />
                                    </View>
                                    <Text style={[styles.timeLabel, isCurrent && styles.currentText]}>
                                        {t(`prayerTimesScreen.prayers.${key}`)}
                                    </Text>
                                    {isCurrent && (
                                        <View style={[common.badge, styles.nowBadge]}>
                                            <Text style={[common.badgeText, styles.nowBadgeText]}>{t('prayerTimesScreen.now')}</Text>
                                        </View>
                                    )}
                                    <Text style={[styles.timeValue, (isCurrent || isNext) && styles.currentText]}>{today[key]}</Text>
                                </View>
                            );
                        })}
                    </View>
                )}

            </ScrollView>

            {showLocationPicker && (
                <PrayerLocationPicker
                    currentId={location.id}
                    onSelect={(picked) => {
                        selectLocation(picked);
                        // A city picked by hand would be overridden by travel mode's next check
                        void setTravelMode(false);
                    }}
                    onClose={() => setShowLocationPicker(false)}
                />
            )}
        </View>
    );
};
