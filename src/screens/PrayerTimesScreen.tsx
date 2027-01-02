import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LocateFixed, MapPin, Settings, SunMoon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { ProgressBar } from '@/components/ProgressBar';
import { MethodNotice } from '@/components/MethodNotice';
import { NoticeLine } from '@/components/NoticeLine';
import { PrayerLocationPicker } from '@/components/PrayerLocationPicker';
import { SunTeaser } from '@/components/SunTeaser';
import { ValueRow } from '@/components/ValueRow';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { prayerLocationSetting } from '@/services/prayerPlace';
import { useNotifyProblem } from '@/hooks/useNotifyProblem';
import { useToday } from '@/hooks/useToday';
import { useUsedMethod } from '@/hooks/useUsedMethod';
import { screenLinkProps } from '@/navigation/webLinks';
import { formatLocationName, placeNames } from '@/utils/placeNames';
import { placeNow, placeOffset, shownTime } from '@/utils/placeTime';
import { zoneClock } from '@/utils/timeZones';
import { PRAYER_ICONS } from '@/constants/prayerIcons';
import { PrayerTime } from '@/types';
import {
    PRAYER_KEYS,
    PrayerLocation,
    PrayerStatus,
    detectPrayerLocation,
    fetchPrayerTimes,
    findPrayerDay,
    formatCountdown,
    formatPrayerDate,
    getNotificationSettings,
    getPrayerStatus,
    isPrayerNotificationSupported,
    setTravelMode,
} from '@/services/prayerTimes';
import { fastingCountdownKind, isFastingDay } from '@/utils/fasting';
import { createStyles } from './PrayerTimesScreen.styles';
import { guideTarget } from '@/services/guide';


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
                <Text style={styles.heroProgressText}>{t(`prayerTimesScreen.prayers.${currentKey}`)} {shownTime(status.currentTime)}</Text>
                <Text style={styles.heroProgressText}>{t(`prayerTimesScreen.prayers.${nextKey}`)} {shownTime(status.nextTime)}</Text>
            </View>
        </View>
    );
};

export const PrayerTimesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const [loaded, setLoaded] = useState<{ placeId: string; times: PrayerTime[] } | null>(null);
    const [now, setNow] = useState(new Date());
    const [locating, setLocating] = useState(false);
    const [showLocationPicker, setShowLocationPicker] = useState(false);
    // Fasting mode lives in the notification settings, which may change while this screen is open below them
    const [fastingMode, setFastingMode] = useState(false);

    const location = usePrayerLocation();
    // Never one place's times under another's name; after a change of method the old ones stay until the new ones are there
    const times = loaded?.placeId === location.id ? loaded.times : null;
    const day = useToday(location.zone);
    const chosenMethod = location.method ?? 'diyanet';
    const usedMethod = useUsedMethod(location);
    const notifyProblem = useNotifyProblem(location);

    // Again on a new day: the year may have turned while the screen stayed open
    useEffect(() => {
        let cancelled = false;
        void fetchPrayerTimes(location).then(fetched => { if (!cancelled) setLoaded({ placeId: location.id, times: fetched }); });
        return () => { cancelled = true; };
    }, [location, day]);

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

    const status = useMemo(() => (times ? getPrayerStatus(times, now, location.zone) : null), [times, now, location.zone]);

    // Moves on the moment the next prayer time comes, instead of up to 15 s later with the countdown stuck at zero
    const nextAtMs = status?.nextAt.getTime();
    useEffect(() => {
        if (nextAtMs === undefined) return;
        const timer = setTimeout(() => setNow(new Date()), Math.max(0, nextAtMs - Date.now()) + 250);
        return () => clearTimeout(timer);
    }, [nextAtMs]);
    // On a fasting day the countdown to imsak and akşam reads sahur and iftar (the day counted down to decides)
    const fastingKind = status && fastingCountdownKind(status.nextIndex, isFastingDay(status.nextDay.hicri, fastingMode));
    const countdownLabel = !status ? ''
        : fastingKind === 'iftar' ? t('prayerTimesScreen.untilIftar')
            : fastingKind === 'sahur' ? t('prayerTimesScreen.untilSahur')
                : t('prayerTimesScreen.timeRemaining', { label: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[status.nextIndex]}`) });

    const selectLocation = (selected: PrayerLocation) => {
        updateSettings({ prayerLocation: prayerLocationSetting(selected, settings.prayerLocation) });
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

    if (!times || !status) {
        return <LoadingView />;
    }

    const { today } = status;
    // The running day, yesterday's until its yatsı, is the heading at home; next to a clock of the place it is that clock's day
    const isOtherClock = placeOffset(location.zone, now.getTime()) !== -now.getTimezoneOffset();
    const placeDate = isOtherClock ? placeNow(location.zone, now) : status.date;
    const hijriDate = (isOtherClock && findPrayerDay(times, placeDate)?.hicri) || today.hicri;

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
                    {isOtherClock && (
                        <Text style={styles.placeClock}>
                            {t('prayerTimesScreen.placeClock', { place: placeNames(location).province, time: zoneClock(location.zone, now.getTime()) })}
                        </Text>
                    )}
                    <Text style={styles.dateText}>{formatPrayerDate(placeDate, i18n.language)}</Text>
                    <Text style={styles.hicriText}>{hijriDate}</Text>

                    <Countdown status={status} label={countdownLabel} />
                </View>

                <MethodNotice chosen={chosenMethod} used={usedMethod} />
                {notifyProblem && <NoticeLine text={t(notifyProblem === 'tooFar' ? 'prayerTimesScreen.cannotNotify' : 'prayerTimesScreen.lateYatsi')} />}

                <View style={styles.timesCard}>
                    {PRAYER_KEYS.map((key, index) => {
                        const Icon = PRAYER_ICONS[index];
                        const isCurrent = index === status.currentIndex;
                        const isPast = !isCurrent && status.times[index] <= now;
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
                                <Text style={[styles.timeValue, (isCurrent || isNext) && styles.currentText]}>{shownTime(today[key])}</Text>
                            </View>
                        );
                    })}
                </View>

                <View ref={guideTarget('prayer-times-sun')} collapsable={false} style={common.mbMd}>
                    <SunTeaser location={location} method={usedMethod} now={now} onPress={() => navigation.navigate('Sun')} />
                </View>

                <View ref={guideTarget('prayer-times-method')} collapsable={false} style={common.groupCard}>
                    <ValueRow
                        icon={SunMoon}
                        title={t('screenTitles.prayerMethod')}
                        note={usedMethod && usedMethod !== 'diyanet' ? t(`prayerMethods.names.${usedMethod}`) : undefined}
                        onPress={() => navigation.navigate('PrayerMethod')}
                        linkProps={screenLinkProps}
                    />
                </View>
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
