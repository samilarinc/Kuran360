import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioPlayer, createPlayer, onStatus, releasePlayer } from '@/services/audioPlayer';
import { View, Text, ScrollView, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { AlarmClock, BellOff, BellRing, CalendarClock, CheckCircle2, ChevronDown, Landmark, Maximize2, Moon, MoonStar, Music, Plane, Play, Plus, Sparkles, Square, Star, Sunrise, Trash2, UtensilsCrossed, Vibrate } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ModernSwitch } from '@/components/ModernSwitch';
import { SettingItem } from '@/components/SettingItem';
import { CityPickerModal } from '@/components/CityPickerModal';
import { OngoingStylePicker } from '@/components/OngoingStylePicker';
import { PRAYER_COLORS, PRAYER_ICONS } from '@/constants/prayerIcons';
import { PrayerTime } from '@/types';
import {
    ALARM_DEFAULT_SOUND,
    ALERT_BEFORE_OPTIONS,
    BUILT_IN_SOUNDS,
    CUMA_BEFORE_OPTIONS,
    MORNING_ALARM_OFFSETS,
    MORNING_ALARM_SNOOZE_OPTIONS,
    MorningAlarmSettings,
    PRAYER_KEYS,
    PrayerNotificationSettings,
    SAHUR_BEFORE_OPTIONS,
    alertSoundUri,
    canScheduleExactAlarms,
    canUseFullScreenIntent,
    deleteAlertSound,
    detectPrayerLocation,
    fetchPrayerTimes,
    findPrayerDay,
    findPrayerLocation,
    formatLocationName,
    getMissedPrayers,
    getNotificationSettings,
    hasAnyNotification,
    hasNotificationPermission,
    importAlertSound,
    isOngoingNotificationSupported,
    isPrayerNotificationSupported,
    isTravelModeOn,
    morningAlarmTime,
    openExactAlarmSettings,
    openFullScreenIntentSettings,
    requestNotificationPermission,
    saveNotificationSettings,
    setTravelMode,
    syncPrayerNotifications,
} from '@/services/prayerTimes';
import { SPECIAL_DAY_LEAD_OPTIONS } from '@/utils/specialDayReminders';
import { createStyles } from './PrayerNotificationSettingsScreen.styles';

/** A row of choice pills; `format` labels each value */
const Pills = <T extends string | number>({ options, value, onChange, format }: {
    options: readonly T[];
    value: T;
    onChange: (value: T) => void;
    format: (value: T) => string;
}) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <View style={styles.pills}>
            {options.map(option => {
                const selected = option === value;
                return (
                    <TouchableOpacity key={String(option)} style={[styles.pill, selected && common.selected]} onPress={() => onChange(option)}>
                        <Text style={[styles.pillText, selected && common.buttonTextPrimary]}>{format(option)}</Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const ALARM_ANCHORS: MorningAlarmSettings['anchor'][] = ['imsak', 'gunes'];

/** The full-screen alert and the morning alarm are Android only */
const IS_ANDROID = Platform.OS === 'android';

/** Prayer time settings: travel mode, alerts, the morning alarm and the ongoing countdown. Opened from Settings and the Prayer Times screen. */
export const PrayerNotificationSettingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { settings: appSettings, updateSettings } = useSettings();
    const [settings, setSettings] = useState<PrayerNotificationSettings | null>(null);
    const [today, setToday] = useState<PrayerTime | undefined>();
    const [exactAlarms, setExactAlarms] = useState(canScheduleExactAlarms);
    const [fullScreenAllowed, setFullScreenAllowed] = useState(canUseFullScreenIntent);
    const [permission, setPermission] = useState(true);
    const [travelOn, setTravelOn] = useState(false);
    /** Prayer whose sound is being picked */
    const [soundPickerFor, setSoundPickerFor] = useState<number | null>(null);
    const [alarmSoundPicker, setAlarmSoundPicker] = useState(false);
    const [missed] = useState(getMissedPrayers);
    /** Sound from "Seslerim" being previewed */
    const [playing, setPlaying] = useState<string | null>(null);
    const previewRef = useRef<AudioPlayer | null>(null);

    const stopPreview = useCallback(async () => {
        const sound = previewRef.current;
        previewRef.current = null;
        setPlaying(null);
        releasePlayer(sound);
    }, []);

    useEffect(() => () => { stopPreview(); }, [stopPreview]);

    const togglePreview = async (name: string) => {
        const wasPlaying = playing === name;
        await stopPreview();
        if (wasPlaying) return;
        try {
            const sound = createPlayer(alertSoundUri(name));
            previewRef.current = sound;
            setPlaying(name);
            onStatus(sound, status => {
                if ((status.didJustFinish || status.error) && previewRef.current === sound) stopPreview();
            });
            sound.play();
        } catch (error) {
            console.error('Error playing alert sound:', error);
        }
    };
    const supported = isPrayerNotificationSupported();
    const location = findPrayerLocation(appSettings.prayerLocation?.id);

    useEffect(() => {
        isTravelModeOn().then(setTravelOn);
        hasNotificationPermission().then(setPermission);
    }, []);

    useEffect(() => {
        getNotificationSettings().then(setSettings);
        fetchPrayerTimes(location)
            .then(times => setToday(findPrayerDay(times, new Date())))
            .catch(() => { });
    }, [location]);

    // Permissions are granted in the system settings; check again on return
    useEffect(() => {
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            setExactAlarms(canScheduleExactAlarms());
            setFullScreenAllowed(canUseFullScreenIntent());
            hasNotificationPermission().then(setPermission);
        });
        return () => subscription.remove();
    }, []);

    const askPermission = async () => {
        const granted = await requestNotificationPermission();
        setPermission(granted);
        if (!granted) Alert.alert(t('prayerNotifications.permissionTitle'), t('prayerNotifications.permissionMessage'));
        return granted;
    };

    const update = useCallback(async (next: PrayerNotificationSettings) => {
        if (!settings) return;
        if (hasAnyNotification(next) && !permission && !(await askPermission())) return;
        setSettings(next);
        await saveNotificationSettings(next);
        try {
            await syncPrayerNotifications(location, t, i18n.language);
        } catch (error) {
            console.error('Error applying prayer notification settings:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerNotifications.errorMessage'));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings, permission, location, t, i18n.language]);

    const updateAlert = (index: number, change: Partial<PrayerNotificationSettings['alerts'][number]>) => {
        if (!settings) return;
        update({ ...settings, alerts: settings.alerts.map((alert, i) => (i === index ? { ...alert, ...change } : alert)) });
    };

    const updateMorningAlarm = (change: Partial<MorningAlarmSettings>) => {
        if (!settings) return;
        update({ ...settings, morningAlarm: { ...settings.morningAlarm, ...change } });
    };

    /** Keeps the minutes when the other anchor offers them, else takes its first choice */
    const changeAlarmAnchor = (anchor: MorningAlarmSettings['anchor']) => {
        if (!settings) return;
        const options = MORNING_ALARM_OFFSETS[anchor];
        updateMorningAlarm({ anchor, offset: options.includes(settings.morningAlarm.offset) ? settings.morningAlarm.offset : options[0] });
    };

    const updateSpecialDays = (change: Partial<PrayerNotificationSettings['specialDays']>) => {
        if (!settings) return;
        update({ ...settings, specialDays: { ...settings.specialDays, ...change } });
    };

    const updateSpecialDayCategory = (change: Partial<PrayerNotificationSettings['specialDays']['categories']>) => {
        if (!settings) return;
        updateSpecialDays({ categories: { ...settings.specialDays.categories, ...change } });
    };

    /** Turning travel mode on looks the location up right away (asking for permission) */
    const toggleTravelMode = async (on: boolean) => {
        if (on) {
            try {
                const result = await detectPrayerLocation();
                if (result.status === 'denied') {
                    Alert.alert(t('prayerTimesScreen.permissionDeniedTitle'), t('prayerTimesScreen.permissionDeniedMessage'));
                    return;
                }
                if (result.status === 'notFound') {
                    Alert.alert(t('prayerTimesScreen.locationNotFoundTitle'), t('prayerTimesScreen.locationNotFoundMessage'));
                } else {
                    const found = result.location;
                    updateSettings({ prayerLocation: { id: found.id, cityName: found.cityName, districtName: found.districtName || null } });
                }
            } catch (error) {
                console.error('Error getting location:', error);
                Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerTimesScreen.locationErrorMessage'));
                return;
            }
        }
        await setTravelMode(on);
        setTravelOn(on);
    };

    const soundLabel = (sound: string) =>
        BUILT_IN_SOUNDS.includes(sound)
            ? t(`prayerNotifications.sounds.${sound}`)
            : settings?.sounds.find(entry => entry.name === sound)?.label ?? t('prayerNotifications.sounds.default');

    const alarmSoundLabel = (sound: string) =>
        settings?.sounds.find(entry => entry.name === sound)?.label ?? t('prayerNotifications.morningAlarm.defaultSound');

    const addSound = async () => {
        if (!settings) return;
        try {
            const picked = await importAlertSound();
            if (picked) update({ ...settings, sounds: [...settings.sounds, picked] });
        } catch (error) {
            console.error('Error importing alert sound:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerNotifications.soundError'));
        }
    };

    /** Prayers set to a removed sound go back to the default, the morning alarm to the alarm sound */
    const removeSound = (name: string) => {
        if (!settings) return;
        if (playing === name) stopPreview();
        deleteAlertSound(name);
        update({
            ...settings,
            sounds: settings.sounds.filter(sound => sound.name !== name),
            alerts: settings.alerts.map(alert => (alert.sound === name ? { ...alert, sound: 'default' } : alert)),
            morningAlarm: settings.morningAlarm.sound === name ? { ...settings.morningAlarm, sound: ALARM_DEFAULT_SOUND } : settings.morningAlarm,
        });
    };

    return (
        <View style={common.container}>
            <AppHeader
                title={t('prayerNotifications.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView contentContainerStyle={[common.pMd, common.pbXl]}>
                <Text style={styles.sectionTitle}>{t('prayerNotifications.locationTitle')}</Text>
                <View style={styles.card}>
                    <SettingItem
                        title={t('prayerTimesScreen.travelModeTitle')}
                        description={t('prayerTimesScreen.travelModeDescription')}
                        value={travelOn}
                        onValueChange={toggleTravelMode}
                        icon={<Plane size={20} color={theme.accent} />}
                        iconColor={theme.accent}
                        theme={theme}
                    />
                </View>

                {!supported && (
                    <View style={common.card}>
                        <Text style={[common.text, common.textCenter]}>{t('prayerNotifications.appOnly')}</Text>
                    </View>
                )}

                {supported && settings && (
                    <>
                        {hasAnyNotification(settings) && !permission && (
                            <View style={[common.card, styles.warningCard]}>
                                <View style={[common.row, common.gapSm, common.mbSm]}>
                                    <BellOff size={20} color={theme.warning} />
                                    <Text style={[common.textStrong, common.flex1]}>{t('prayerNotifications.permissionCardTitle')}</Text>
                                </View>
                                <Text style={[common.smallText, common.mbMd]}>{t('prayerNotifications.permissionCardMessage')}</Text>
                                <AppButton title={t('prayerNotifications.permissionButton')} size="small" onPress={askPermission} />
                            </View>
                        )}

                        {hasAnyNotification(settings) && permission && !exactAlarms && (
                            <View style={[common.card, styles.warningCard]}>
                                <View style={[common.row, common.gapSm, common.mbSm]}>
                                    <AlarmClock size={20} color={theme.warning} />
                                    <Text style={[common.textStrong, common.flex1]}>{t('prayerNotifications.exactAlarmTitle')}</Text>
                                </View>
                                <Text style={[common.smallText, common.mbMd]}>{t('prayerNotifications.exactAlarmMessage')}</Text>
                                <AppButton title={t('prayerNotifications.exactAlarmButton')} size="small" onPress={openExactAlarmSettings} />
                            </View>
                        )}

                        {IS_ANDROID && (settings.fullScreen || settings.morningAlarm.enabled) && permission && !fullScreenAllowed && (
                            <View style={[common.card, styles.warningCard]}>
                                <View style={[common.row, common.gapSm, common.mbSm]}>
                                    <Maximize2 size={20} color={theme.warning} />
                                    <Text style={[common.textStrong, common.flex1]}>{t('prayerNotifications.fullScreenPermissionTitle')}</Text>
                                </View>
                                <Text style={[common.smallText, common.mbMd]}>{t('prayerNotifications.fullScreenPermissionMessage')}</Text>
                                <AppButton title={t('prayerNotifications.fullScreenPermissionButton')} size="small" onPress={openFullScreenIntentSettings} />
                            </View>
                        )}

                        <Text style={styles.sectionTitle}>{t('prayerNotifications.alertsTitle')}</Text>
                        <View style={styles.card}>
                            {PRAYER_KEYS.map((key, index) => {
                                const Icon = PRAYER_ICONS[index];
                                const alert = settings.alerts[index];
                                return (
                                    <View key={key} style={[styles.prayerRow, index === PRAYER_KEYS.length - 1 && styles.prayerRowLast]}>
                                        <View style={common.row}>
                                            <View style={[styles.prayerIcon, { backgroundColor: PRAYER_COLORS[index] + '1F' }]}>
                                                <Icon size={20} color={PRAYER_COLORS[index]} />
                                            </View>
                                            <View style={common.flex1}>
                                                <Text style={common.textStrong}>
                                                    {t(`prayerTimesScreen.prayers.${key}`)}
                                                    {today && <Text style={styles.prayerTime}>  {today[key]}</Text>}
                                                </Text>
                                                <Text style={common.smallText}>{t('prayerNotifications.atTime')}</Text>
                                            </View>
                                            <ModernSwitch value={alert.atTime} onValueChange={value => updateAlert(index, { atTime: value })} theme={theme} />
                                        </View>
                                        <View style={styles.beforeRow}>
                                            <Text style={styles.beforeLabel}>{t('prayerNotifications.before')}</Text>
                                            <Pills
                                                options={ALERT_BEFORE_OPTIONS}
                                                value={alert.before}
                                                onChange={before => updateAlert(index, { before })}
                                                format={minutes => (minutes === 0 ? t('prayerNotifications.off') : String(minutes))}
                                            />
                                        </View>
                                        <TouchableOpacity style={styles.soundRow} onPress={() => setSoundPickerFor(index)}>
                                            <Music size={16} color={theme.textSecondary} />
                                            <Text style={[common.smallText, common.flex1]} numberOfLines={1}>
                                                {t('prayerNotifications.soundLabel', { sound: soundLabel(alert.sound) })}
                                            </Text>
                                            <ChevronDown size={16} color={theme.textSecondary} />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })}
                        </View>

                        <View style={styles.card}>
                            <SettingItem
                                title={t('prayerNotifications.cumaTitle')}
                                value={settings.cuma.enabled}
                                onValueChange={enabled => update({ ...settings, cuma: { ...settings.cuma, enabled } })}
                                icon={<Landmark size={20} color={theme.accent} />}
                                iconColor={theme.accent}
                                theme={theme}
                            />
                            {settings.cuma.enabled && (
                                <View style={styles.subOptions}>
                                    <Text style={styles.beforeLabel}>{t('prayerNotifications.cumaBefore')}</Text>
                                    <Pills
                                        options={CUMA_BEFORE_OPTIONS}
                                        value={settings.cuma.before}
                                        onChange={before => update({ ...settings, cuma: { ...settings.cuma, before } })}
                                        format={String}
                                    />
                                </View>
                            )}
                        </View>

                        <View style={styles.card}>
                            <SettingItem
                                title={t('prayerNotifications.kazaTitle')}
                                description={t('prayerNotifications.kazaDescription')}
                                value={settings.kaza.enabled}
                                onValueChange={enabled => update({ ...settings, kaza: { enabled } })}
                                icon={<CheckCircle2 size={20} color={theme.accent} />}
                                iconColor={theme.accent}
                                theme={theme}
                            />
                            {settings.kaza.enabled && missed.length > 0 && (
                                <View style={styles.subOptions}>
                                    <Text style={styles.beforeLabel}>{t('prayerNotifications.kazaListTitle')}</Text>
                                    <Text style={common.text}>
                                        {PRAYER_KEYS.map((key, index) => ({ key, count: missed.filter(entry => entry.index === index).length }))
                                            .filter(entry => entry.count > 0)
                                            .map(entry => `${t(`prayerNotifications.kazaLabels.${entry.key}`)} ${entry.count}`)
                                            .join(' · ')}
                                    </Text>
                                </View>
                            )}
                        </View>

                        {IS_ANDROID && (
                            <View style={styles.card}>
                                <SettingItem
                                    title={t('prayerNotifications.fullScreenTitle')}
                                    description={t('prayerNotifications.fullScreenDescription')}
                                    value={settings.fullScreen}
                                    onValueChange={fullScreen => update({ ...settings, fullScreen })}
                                    icon={<Maximize2 size={20} color={theme.accent} />}
                                    iconColor={theme.accent}
                                    theme={theme}
                                />
                            </View>
                        )}

                        {IS_ANDROID && (
                            <>
                                <Text style={styles.sectionTitle}>{t('prayerNotifications.morningAlarm.sectionTitle')}</Text>
                                <View style={styles.card}>
                                    <SettingItem
                                        title={t('prayerNotifications.morningAlarm.title')}
                                        description={t('prayerNotifications.morningAlarm.description')}
                                        value={settings.morningAlarm.enabled}
                                        onValueChange={enabled => updateMorningAlarm({ enabled })}
                                        icon={<Sunrise size={20} color={theme.accent} />}
                                        iconColor={theme.accent}
                                        theme={theme}
                                    />
                                    {settings.morningAlarm.enabled && (
                                        <>
                                            <View style={styles.subOptions}>
                                                <View style={common.segmented} accessibilityRole="tablist">
                                                    {ALARM_ANCHORS.map(anchor => {
                                                        const active = settings.morningAlarm.anchor === anchor;
                                                        return (
                                                            <TouchableOpacity
                                                                key={anchor}
                                                                style={[common.segment, active && common.segmentActive]}
                                                                onPress={() => changeAlarmAnchor(anchor)}
                                                                activeOpacity={0.8}
                                                                accessibilityRole="tab"
                                                                accessibilityState={{ selected: active }}
                                                            >
                                                                <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                                                    {t(anchor === 'imsak' ? 'prayerNotifications.morningAlarm.anchorImsak' : 'prayerNotifications.morningAlarm.anchorGunes')}
                                                                </Text>
                                                                {active && <View style={common.segmentGilding} />}
                                                            </TouchableOpacity>
                                                        );
                                                    })}
                                                </View>
                                                <View style={styles.beforeRow}>
                                                    <Text style={styles.beforeLabel}>
                                                        {t(settings.morningAlarm.anchor === 'imsak' ? 'prayerNotifications.morningAlarm.offsetImsak' : 'prayerNotifications.morningAlarm.offsetGunes')}
                                                    </Text>
                                                    <Pills
                                                        options={MORNING_ALARM_OFFSETS[settings.morningAlarm.anchor]}
                                                        value={settings.morningAlarm.offset}
                                                        onChange={offset => updateMorningAlarm({ offset })}
                                                        format={String}
                                                    />
                                                </View>
                                                {today && (
                                                    <Text style={[common.smallText, common.mtSm]}>
                                                        {t('prayerNotifications.morningAlarm.nextTime', { time: morningAlarmTime(settings.morningAlarm, today) })}
                                                    </Text>
                                                )}
                                                <TouchableOpacity style={styles.soundRow} onPress={() => setAlarmSoundPicker(true)}>
                                                    <Music size={16} color={theme.textSecondary} />
                                                    <Text style={[common.smallText, common.flex1]} numberOfLines={1}>
                                                        {t('prayerNotifications.soundLabel', { sound: alarmSoundLabel(settings.morningAlarm.sound) })}
                                                    </Text>
                                                    <ChevronDown size={16} color={theme.textSecondary} />
                                                </TouchableOpacity>
                                            </View>
                                            <SettingItem
                                                title={t('prayerNotifications.morningAlarm.vibrate')}
                                                value={settings.morningAlarm.vibrate}
                                                onValueChange={vibrate => updateMorningAlarm({ vibrate })}
                                                icon={<Vibrate size={20} color={theme.accent} />}
                                                iconColor={theme.accent}
                                                theme={theme}
                                            />
                                            <View style={styles.subOptions}>
                                                <Text style={styles.beforeLabel}>{t('prayerNotifications.morningAlarm.snooze')}</Text>
                                                <Pills
                                                    options={MORNING_ALARM_SNOOZE_OPTIONS}
                                                    value={settings.morningAlarm.snooze}
                                                    onChange={snooze => updateMorningAlarm({ snooze })}
                                                    format={String}
                                                />
                                            </View>
                                        </>
                                    )}
                                </View>
                            </>
                        )}

                        <Text style={styles.sectionTitle}>{t('prayerNotifications.fastingTitle')}</Text>
                        <View style={styles.card}>
                            <SettingItem
                                title={t('prayerNotifications.ramadanTitle')}
                                value={settings.fasting.ramadan}
                                onValueChange={ramadan => update({ ...settings, fasting: { ...settings.fasting, ramadan } })}
                                icon={<Moon size={20} color={theme.accent} />}
                                iconColor={theme.accent}
                                theme={theme}
                            />
                            <SettingItem
                                title={t('prayerNotifications.fastingModeTitle')}
                                description={t('prayerNotifications.fastingModeDescription')}
                                value={settings.fasting.mode}
                                onValueChange={mode => update({ ...settings, fasting: { ...settings.fasting, mode } })}
                                icon={<UtensilsCrossed size={20} color={theme.accent} />}
                                iconColor={theme.accent}
                                theme={theme}
                            />
                            {(settings.fasting.ramadan || settings.fasting.mode) && (
                                <View style={styles.subOptions}>
                                    <Text style={styles.beforeLabel}>{t('prayerNotifications.sahurBefore')}</Text>
                                    <Pills
                                        options={SAHUR_BEFORE_OPTIONS}
                                        value={settings.fasting.sahurBefore}
                                        onChange={sahurBefore => update({ ...settings, fasting: { ...settings.fasting, sahurBefore } })}
                                        format={minutes => (minutes === 0 ? t('prayerNotifications.off') : String(minutes))}
                                    />
                                </View>
                            )}
                        </View>

                        <Text style={styles.sectionTitle}>{t('specialDays.settings.sectionTitle')}</Text>
                        <View style={styles.card}>
                            <SettingItem
                                title={t('specialDays.settings.enabledTitle')}
                                description={t('specialDays.settings.enabledDescription')}
                                value={settings.specialDays.enabled}
                                onValueChange={enabled => updateSpecialDays({ enabled })}
                                icon={<MoonStar size={20} color={theme.accent} />}
                                iconColor={theme.accent}
                                theme={theme}
                            />
                            {settings.specialDays.enabled && (
                                <>
                                    <SettingItem
                                        title={t('specialDays.settings.kandilTitle')}
                                        description={t('specialDays.settings.kandilDescription')}
                                        value={settings.specialDays.categories.kandil}
                                        onValueChange={kandil => updateSpecialDayCategory({ kandil })}
                                        icon={<Star size={20} color={theme.accent} />}
                                        iconColor={theme.accent}
                                        theme={theme}
                                    />
                                    <SettingItem
                                        title={t('specialDays.settings.bayramTitle')}
                                        description={t('specialDays.settings.bayramDescription')}
                                        value={settings.specialDays.categories.bayram}
                                        onValueChange={bayram => updateSpecialDayCategory({ bayram })}
                                        icon={<Sparkles size={20} color={theme.accent} />}
                                        iconColor={theme.accent}
                                        theme={theme}
                                    />
                                    <SettingItem
                                        title={t('specialDays.settings.blessedTitle')}
                                        description={t('specialDays.settings.blessedDescription')}
                                        value={settings.specialDays.categories.blessed}
                                        onValueChange={blessed => updateSpecialDayCategory({ blessed })}
                                        icon={<CalendarClock size={20} color={theme.accent} />}
                                        iconColor={theme.accent}
                                        theme={theme}
                                    />
                                    <View style={styles.subOptions}>
                                        <Text style={styles.beforeLabel}>{t('specialDays.settings.leadLabel')}</Text>
                                        <Pills
                                            options={SPECIAL_DAY_LEAD_OPTIONS}
                                            value={settings.specialDays.leadDays}
                                            onChange={leadDays => updateSpecialDays({ leadDays })}
                                            format={days => (days === 0 ? t('prayerNotifications.off') : String(days))}
                                        />
                                    </View>
                                </>
                            )}
                        </View>

                        <Text style={styles.sectionTitle}>{t('prayerNotifications.mySoundsTitle')}</Text>
                        <View style={styles.card}>
                            {settings.sounds.map(sound => (
                                <View key={sound.name} style={styles.soundItem}>
                                    <Music size={18} color={theme.textSecondary} />
                                    <Text style={[common.text, common.flex1]} numberOfLines={1}>{sound.label}</Text>
                                    <TouchableOpacity
                                        style={styles.previewButton}
                                        onPress={() => togglePreview(sound.name)}
                                        accessibilityLabel={t(playing === sound.name ? 'prayerNotifications.stopSound' : 'prayerNotifications.playSound')}
                                    >
                                        {playing === sound.name
                                            ? <Square size={14} color={theme.primary} fill={theme.primary} />
                                            : <Play size={16} color={theme.primary} fill={theme.primary} />}
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => removeSound(sound.name)} accessibilityLabel={t('prayerNotifications.deleteSound')}>
                                        <Trash2 size={18} color={theme.error} />
                                    </TouchableOpacity>
                                </View>
                            ))}
                            <TouchableOpacity style={styles.soundItem} onPress={addSound}>
                                <Plus size={18} color={theme.primary} />
                                <Text style={[common.textAccent, common.flex1]}>{t('prayerNotifications.addSound')}</Text>
                            </TouchableOpacity>
                        </View>

                        {Platform.OS === 'ios' && (
                            <Text style={[common.footerText, common.mtSm]}>{t('prayerNotifications.iosSoundNote')}</Text>
                        )}

                        {/* The ongoing countdown: a notification on Android, a Live Activity on iOS (which has no collapsed view) */}
                        {isOngoingNotificationSupported() && (
                            <>
                                <Text style={styles.sectionTitle}>{t('prayerNotifications.ongoingSectionTitle')}</Text>
                                <View style={styles.card}>
                                    <SettingItem
                                        title={t(Platform.OS === 'ios' ? 'prayerNotifications.ongoingTitleIos' : 'prayerNotifications.ongoingTitle')}
                                        description={t(Platform.OS === 'ios' ? 'prayerNotifications.ongoingDescriptionIos' : 'prayerNotifications.ongoingDescription')}
                                        value={settings.ongoing}
                                        onValueChange={value => update({ ...settings, ongoing: value })}
                                        icon={<BellRing size={20} color={theme.primary} />}
                                        iconColor={theme.primary}
                                        theme={theme}
                                    />
                                    {settings.ongoing && Platform.OS === 'android' && (
                                        <OngoingStylePicker
                                            value={settings.ongoingStyle}
                                            location={formatLocationName(location)}
                                            onChange={ongoingStyle => update({ ...settings, ongoingStyle })}
                                        />
                                    )}
                                </View>
                            </>
                        )}

                        <Text style={[common.footerText, common.mtSm]}>
                            {t('prayerNotifications.locationNote', { location: formatLocationName(location) })}
                        </Text>
                    </>
                )}
            </ScrollView>

            {settings && soundPickerFor !== null && (
                <CityPickerModal
                    visible
                    title={t('prayerNotifications.pickSoundTitle', { label: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[soundPickerFor]}`) })}
                    cities={[...BUILT_IN_SOUNDS, ...settings.sounds.map(sound => sound.name)].map(sound => ({ code: sound, name: soundLabel(sound) }))}
                    onSelect={option => {
                        updateAlert(soundPickerFor, { sound: option.code });
                        setSoundPickerFor(null);
                    }}
                    onClose={() => setSoundPickerFor(null)}
                />
            )}

            {settings && alarmSoundPicker && (
                <CityPickerModal
                    visible
                    title={t('prayerNotifications.morningAlarm.pickSoundTitle')}
                    cities={[ALARM_DEFAULT_SOUND, ...settings.sounds.map(sound => sound.name)].map(sound => ({ code: sound, name: alarmSoundLabel(sound) }))}
                    onSelect={option => {
                        updateMorningAlarm({ sound: option.code });
                        setAlarmSoundPicker(false);
                    }}
                    onClose={() => setAlarmSoundPicker(false)}
                />
            )}
        </View>
    );
};
