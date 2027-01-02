import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useToday } from '@/hooks/useToday';
import { AudioPlayer, createPlayer, onStatus, releasePlayer } from '@/services/audioPlayer';
import { View, Text, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import {
    AlarmClock, Bell, CalendarClock, BellOff, BellRing, CheckCircle2, ChevronDown, ChevronUp, Landmark,
    MapPin, Maximize2, Moon, MoonStar, Music, Plane, Play, Plus, Square, SunMoon, Timer, Trash2, UtensilsCrossed, Vibrate, VolumeX,
    type LucideIcon,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { screenLinkProps } from '@/navigation/webLinks';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { SettingItem } from '@/components/SettingItem';
import { RowIconButton } from '@/components/RowIconButton';
import { CityPickerModal } from '@/components/CityPickerModal';
import { PrayerLocationPicker } from '@/components/PrayerLocationPicker';
import { useNotifyProblem } from '@/hooks/useNotifyProblem';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { useUsedMethod } from '@/hooks/useUsedMethod';
import { formatLocationName } from '@/utils/placeNames';
import { prayerLocationSetting } from '@/services/prayerPlace';
import { shownTime } from '@/utils/placeTime';
import { MethodNotice } from '@/components/MethodNotice';
import { NoticeLine } from '@/components/NoticeLine';
import { OngoingStylePicker } from '@/components/OngoingStylePicker';
import { ValueRow } from '@/components/ValueRow';
import { PRAYER_ICONS } from '@/constants/prayerIcons';
import { HAS_VC56_NATIVE } from '@/constants/nativeFeatures';
import { PrayerTime } from '@/types';
import {
    ALARM_DEFAULT_SOUND,
    ALERT_BEFORE_OPTIONS,
    BUILT_IN_SOUNDS,
    CUMA_BEFORE_OPTIONS,
    CUMA_SILENCE_OPTIONS,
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
    turnsOnNotification,
} from '@/services/prayerTimes';
import { SPECIAL_DAY_LEAD_OPTIONS } from '@/utils/specialDayReminders';
import { createStyles } from './PrayerNotificationSettingsScreen.styles';
import { guideTarget } from '@/services/guide';

/** The values to choose from, as the app's full-width segmented control; `format` labels each one */
const Pills = <T extends string | number>({ options, value, onChange, format }: {
    options: readonly T[];
    value: T;
    onChange: (value: T) => void;
    format: (value: T) => string;
}) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <View style={common.segmented} accessibilityRole="radiogroup">
            {options.map(option => {
                const selected = option === value;
                return (
                    <TouchableOpacity
                        key={String(option)}
                        style={[common.segment, styles.pillSegment, selected && common.segmentActive]}
                        onPress={() => onChange(option)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                    >
                        <Text style={[common.segmentText, selected && common.segmentTextActive]} numberOfLines={1}>{format(option)}</Text>
                        {selected && <View style={common.segmentGilding} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

/** A timing setting: its icon, name and the chosen value spelled out, the values to pick from under it */
const Choice: React.FC<{ icon: LucideIcon; label: string; value: string; note?: string; children: React.ReactNode }> = ({ icon: Icon, label, value, note, children }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <View style={styles.choice}>
            <View style={styles.choiceHeader}>
                <View style={styles.iconWrap}>
                    <Icon size={16} color={theme.iconPrimary} />
                </View>
                <Text style={[common.text, common.flex1]}>{label}</Text>
                <Text style={styles.valueText}>{value}</Text>
            </View>
            {children}
            {note && <Text style={styles.choiceNote}>{note}</Text>}
        </View>
    );
};

/** A missing permission in the notice card at the top */
interface Notice {
    key: string;
    icon: LucideIcon;
    title: string;
    message: string;
    button: string;
    onPress: () => void;
}

const ALARM_ANCHORS: MorningAlarmSettings['anchor'][] = ['imsak', 'gunes'];

const IMSAK = PRAYER_KEYS.indexOf('imsak');
const OGLE = PRAYER_KEYS.indexOf('ogle');

/** The full-screen alert and the morning alarm are Android only */
const IS_ANDROID = Platform.OS === 'android';
const HAS_CUMA_SILENCE = IS_ANDROID && HAS_VC56_NATIVE;

/**
 * Prayer time settings, opened from Settings and the Prayer Times screen. The location comes first, then the
 * six prayers as a timetable: each row says what is set for it and opens in place with everything about that
 * prayer (the morning alarm under imsak, the Friday reminder under öğle). The options for every alert, fasting,
 * blessed days and the user's own sounds follow in their own groups.
 */
export const PrayerNotificationSettingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const iconColor = theme.iconPrimary;
    const { settings: appSettings, updateSettings } = useSettings();
    const [settings, setSettings] = useState<PrayerNotificationSettings | null>(null);
    const [today, setToday] = useState<PrayerTime | undefined>();
    const [exactAlarms, setExactAlarms] = useState(canScheduleExactAlarms);
    const [fullScreenAllowed, setFullScreenAllowed] = useState(canUseFullScreenIntent);
    const [permission, setPermission] = useState(true);
    const [travelOn, setTravelOn] = useState(true);
    const [locationPicker, setLocationPicker] = useState(false);
    const [ramadanNear, setRamadanNear] = useState(false);
    /** The prayer whose settings are open; one at a time */
    const [openPrayer, setOpenPrayer] = useState<number | null>(null);
    /** Prayer whose sound is being picked */
    const [soundPickerFor, setSoundPickerFor] = useState<number | null>(null);
    const [alarmSoundPicker, setAlarmSoundPicker] = useState(false);
    const [missed, setMissed] = useState(getMissedPrayers);
    const location = usePrayerLocation();
    const notifyProblem = useNotifyProblem(location);
    const chosenMethod = location.method ?? 'diyanet';
    const usedMethod = useUsedMethod(location);
    const day = useToday(location.zone);
    useEffect(() => { setMissed(getMissedPrayers()); }, [day]);
    /** Sound from "Seslerim" being previewed */
    const [playing, setPlaying] = useState<string | null>(null);
    const previewRef = useRef<AudioPlayer | null>(null);

    const stopPreview = useCallback(async () => {
        const sound = previewRef.current;
        previewRef.current = null;
        setPlaying(null);
        releasePlayer(sound);
    }, []);

    useEffect(() => () => { void stopPreview(); }, [stopPreview]);

    const togglePreview = async (name: string) => {
        const wasPlaying = playing === name;
        await stopPreview();
        if (wasPlaying) return;
        try {
            const sound = createPlayer(alertSoundUri(name));
            previewRef.current = sound;
            setPlaying(name);
            onStatus(sound, status => {
                if ((status.didJustFinish || status.error) && previewRef.current === sound) void stopPreview();
            });
            sound.play();
        } catch (error) {
            console.error('Error playing alert sound:', error);
        }
    };
    const supported = isPrayerNotificationSupported();

    useEffect(() => {
        void isTravelModeOn().then(setTravelOn);
        void hasNotificationPermission().then(setPermission);
    }, []);

    useEffect(() => {
        void getNotificationSettings().then(setSettings);
        void fetchPrayerTimes(location).then(times => {
            setToday(findPrayerDay(times, day));
            // Ramadan is today or starts within the next two days (the Hijri text is always Turkish)
            setRamadanNear([0, 1, 2].some(offset => {
                const date = new Date(day);
                date.setDate(date.getDate() + offset);
                return findPrayerDay(times, date)?.hicri.includes('Ramazan');
            }));
        });
    }, [location, day]);

    // Permissions are granted in the system settings; check again on return
    useEffect(() => {
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            setExactAlarms(canScheduleExactAlarms());
            setFullScreenAllowed(canUseFullScreenIntent());
            setMissed(getMissedPrayers());
            void hasNotificationPermission().then(setPermission);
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
        setSettings(next);
        try {
            await saveNotificationSettings(next);
            // Saved either way; without permission the notice card at the top says so
            if (!permission && turnsOnNotification(settings, next)) await askPermission();
            await syncPrayerNotifications(location, t, i18n.language);
        } catch (error) {
            console.error('Error applying prayer notification settings:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerNotifications.errorMessage'));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings, permission, location, t, i18n.language]);

    const updateAlert = (index: number, change: Partial<PrayerNotificationSettings['alerts'][number]>) => {
        if (!settings) return;
        void update({ ...settings, alerts: settings.alerts.map((alert, i) => (i === index ? { ...alert, ...change } : alert)) });
    };

    const updateMorningAlarm = (change: Partial<MorningAlarmSettings>) => {
        if (!settings) return;
        void update({ ...settings, morningAlarm: { ...settings.morningAlarm, ...change } });
    };

    /** Keeps the minutes when the other anchor offers them, else takes its first choice */
    const changeAlarmAnchor = (anchor: MorningAlarmSettings['anchor']) => {
        if (!settings) return;
        const options = MORNING_ALARM_OFFSETS[anchor];
        updateMorningAlarm({ anchor, offset: options.includes(settings.morningAlarm.offset) ? settings.morningAlarm.offset : options[0] });
    };

    const updateSpecialDays = (change: Partial<PrayerNotificationSettings['specialDays']>) => {
        if (!settings) return;
        void update({ ...settings, specialDays: { ...settings.specialDays, ...change } });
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
                    updateSettings({ prayerLocation: prayerLocationSetting(found, appSettings.prayerLocation) });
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
            if (picked) void update({ ...settings, sounds: [...settings.sounds, picked] });
        } catch (error) {
            console.error('Error importing alert sound:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerNotifications.soundError'));
        }
    };

    /** Prayers set to a removed sound go back to the default, the morning alarm to the alarm sound */
    const removeSound = (name: string) => {
        if (!settings) return;
        if (playing === name) void stopPreview();
        deleteAlertSound(name);
        void update({
            ...settings,
            sounds: settings.sounds.filter(sound => sound.name !== name),
            alerts: settings.alerts.map(alert => (alert.sound === name ? { ...alert, sound: 'default' } : alert)),
            morningAlarm: settings.morningAlarm.sound === name ? { ...settings.morningAlarm, sound: ALARM_DEFAULT_SOUND } : settings.morningAlarm,
        });
    };

    const minutesOrOff = (minutes: number) => (minutes === 0 ? t('prayerNotifications.off') : String(minutes));
    const beforeValue = (minutes: number) =>
        minutes === 0 ? t('prayerNotifications.choice.off') : t('prayerNotifications.summary.before', { minutes });

    /** What is set for a prayer, in a few words under its name ("Vaktinde, 15 dk önce, Alarm 05:56"); null when nothing is */
    const prayerSummary = (index: number): string | null => {
        if (!settings) return null;
        const alert = settings.alerts[index];
        const parts: string[] = [];
        if (alert.atTime) parts.push(t('prayerNotifications.summary.atTime'));
        if (alert.before > 0) parts.push(t('prayerNotifications.summary.before', { minutes: alert.before }));
        if ((alert.atTime || alert.before > 0) && alert.sound !== 'default') parts.push(soundLabel(alert.sound));
        if (index === IMSAK && IS_ANDROID && settings.morningAlarm.enabled) {
            parts.push(today
                ? t('prayerNotifications.summary.alarmAt', { time: morningAlarmTime(settings.morningAlarm, today) })
                : t('prayerNotifications.morningAlarm.title'));
        }
        if (index === OGLE && settings.cuma.enabled) parts.push(t('prayerNotifications.summary.cuma', { minutes: settings.cuma.before }));
        if (index === OGLE && HAS_CUMA_SILENCE && settings.cuma.silence) parts.push(t('prayerNotifications.summary.cumaSilence', { minutes: settings.cuma.silenceMinutes }));
        return parts.length ? parts.join(', ') : null;
    };

    const notices: Notice[] = [];
    if (settings && hasAnyNotification(settings)) {
        if (!permission) {
            notices.push({
                key: 'permission', icon: BellOff, onPress: askPermission,
                title: t('prayerNotifications.permissionCardTitle'),
                message: t('prayerNotifications.permissionCardMessage'),
                button: t('prayerNotifications.permissionButton'),
            });
        } else {
            if (!exactAlarms) {
                notices.push({
                    key: 'exact', icon: AlarmClock, onPress: openExactAlarmSettings,
                    title: t('prayerNotifications.exactAlarmTitle'),
                    message: t('prayerNotifications.exactAlarmMessage'),
                    button: t('prayerNotifications.exactAlarmButton'),
                });
            }
            if (IS_ANDROID && (settings.fullScreen || settings.morningAlarm.enabled) && !fullScreenAllowed) {
                notices.push({
                    key: 'fullScreen', icon: Maximize2, onPress: openFullScreenIntentSettings,
                    title: t('prayerNotifications.fullScreenPermissionTitle'),
                    message: t('prayerNotifications.fullScreenPermissionMessage'),
                    button: t('prayerNotifications.fullScreenPermissionButton'),
                });
            }
        }
    }

    /** The morning alarm, under imsak */
    const renderMorningAlarm = (s: PrayerNotificationSettings) => (
        <>
            <SettingItem
                title={t('prayerNotifications.morningAlarm.title')}
                value={s.morningAlarm.enabled}
                onValueChange={enabled => updateMorningAlarm({ enabled })}
                icon={<AlarmClock size={16} color={iconColor} />}
                iconColor={iconColor}
                theme={theme}
            />
            {s.morningAlarm.enabled && (
                <>
                    <View style={styles.choice}>
                        <View style={[common.segmented, common.mbMd]} accessibilityRole="tablist">
                            {ALARM_ANCHORS.map(anchor => {
                                const active = s.morningAlarm.anchor === anchor;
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
                        <Text style={styles.choiceLabel}>
                            {t(s.morningAlarm.anchor === 'imsak' ? 'prayerNotifications.morningAlarm.offsetImsak' : 'prayerNotifications.morningAlarm.offsetGunes')}
                        </Text>
                        <Pills
                            options={MORNING_ALARM_OFFSETS[s.morningAlarm.anchor]}
                            value={s.morningAlarm.offset}
                            onChange={offset => updateMorningAlarm({ offset })}
                            format={String}
                        />
                        {today && (
                            <Text style={styles.choiceNote}>
                                {t('prayerNotifications.morningAlarm.nextTime', { time: morningAlarmTime(s.morningAlarm, today) })}
                            </Text>
                        )}
                    </View>
                    <ValueRow
                        icon={Music}
                        title={t('prayerNotifications.morningAlarm.soundTitle')}
                        value={alarmSoundLabel(s.morningAlarm.sound)}
                        onPress={() => setAlarmSoundPicker(true)}
                    />
                    <SettingItem
                        title={t('prayerNotifications.morningAlarm.vibrate')}
                        value={s.morningAlarm.vibrate}
                        onValueChange={vibrate => updateMorningAlarm({ vibrate })}
                        icon={<Vibrate size={16} color={iconColor} />}
                        iconColor={iconColor}
                        theme={theme}
                    />
                    <Choice icon={Timer} label={t('prayerNotifications.morningAlarm.snooze')} value={t('prayerNotifications.choice.minutes', { minutes: s.morningAlarm.snooze })}>
                        <Pills
                            options={MORNING_ALARM_SNOOZE_OPTIONS}
                            value={s.morningAlarm.snooze}
                            onChange={snooze => updateMorningAlarm({ snooze })}
                            format={String}
                        />
                    </Choice>
                </>
            )}
        </>
    );

    /** One prayer: the row, and when it is open everything set for that prayer */
    const renderPrayer = (s: PrayerNotificationSettings, key: typeof PRAYER_KEYS[number], index: number) => {
        const Icon = PRAYER_ICONS[index];
        const alert = s.alerts[index];
        const open = openPrayer === index;
        const summary = prayerSummary(index);
        const name = t(`prayerTimesScreen.prayers.${key}`);
        return (
            <View key={key}>
                <TouchableOpacity
                    ref={index === 0 ? guideTarget('prayer-notification-settings-prayer') : undefined}
                    style={[styles.prayerRow, open && styles.prayerRowOpen]}
                    onPress={() => setOpenPrayer(open ? null : index)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    accessibilityLabel={[name, today && shownTime(today[key]), summary ?? t('prayerNotifications.summary.off')].filter(Boolean).join(', ')}
                >
                    <View style={[styles.prayerIcon, { backgroundColor: theme.prayerColors[index] + '1F' }]}>
                        <Icon size={18} color={theme.prayerColors[index]} />
                    </View>
                    <View style={common.flex1}>
                        <Text style={common.textStrong}>{name}</Text>
                        <Text style={[styles.prayerSummary, summary !== null && styles.prayerSummaryOn]} numberOfLines={1}>
                            {summary ?? t('prayerNotifications.summary.off')}
                        </Text>
                    </View>
                    {today && <Text style={[styles.prayerTime, summary === null && styles.prayerTimeOff]}>{shownTime(today[key])}</Text>}
                    {open ? <ChevronUp size={16} color={theme.primary} /> : <ChevronDown size={16} color={theme.secondary} />}
                </TouchableOpacity>

                {open && (
                    <View style={styles.prayerDetails}>
                        <SettingItem
                            title={t('prayerNotifications.atTime')}
                            value={alert.atTime}
                            onValueChange={value => updateAlert(index, { atTime: value })}
                            icon={<Bell size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                        <Choice icon={Timer} label={t('prayerNotifications.before')} value={beforeValue(alert.before)}>
                            <Pills
                                options={ALERT_BEFORE_OPTIONS}
                                value={alert.before}
                                onChange={before => updateAlert(index, { before })}
                                format={minutesOrOff}
                            />
                        </Choice>
                        <ValueRow
                            icon={Music}
                            title={t('prayerNotifications.soundTitle')}
                            value={soundLabel(alert.sound)}
                            onPress={() => setSoundPickerFor(index)}
                        />
                        {index === IMSAK && IS_ANDROID && renderMorningAlarm(s)}
                        {index === OGLE && (
                            <>
                                <SettingItem
                                    title={t('prayerNotifications.cumaTitle')}
                                    value={s.cuma.enabled}
                                    onValueChange={enabled => update({ ...s, cuma: { ...s.cuma, enabled } })}
                                    icon={<Landmark size={16} color={iconColor} />}
                                    iconColor={iconColor}
                                    theme={theme}
                                />
                                {s.cuma.enabled && (
                                    <Choice icon={Timer} label={t('prayerNotifications.cumaBefore')} value={beforeValue(s.cuma.before)}>
                                        <Pills
                                            options={CUMA_BEFORE_OPTIONS}
                                            value={s.cuma.before}
                                            onChange={before => update({ ...s, cuma: { ...s.cuma, before } })}
                                            format={String}
                                        />
                                    </Choice>
                                )}
                                {HAS_CUMA_SILENCE && (
                                    <SettingItem
                                        title={t('prayerNotifications.cumaSilenceTitle')}
                                        value={s.cuma.silence}
                                        onValueChange={silence => update({ ...s, cuma: { ...s.cuma, silence } })}
                                        icon={<VolumeX size={16} color={iconColor} />}
                                        iconColor={iconColor}
                                        theme={theme}
                                    />
                                )}
                                {HAS_CUMA_SILENCE && s.cuma.silence && (
                                    <Choice
                                        icon={Timer}
                                        label={t('prayerNotifications.cumaSilenceFor')}
                                        value={t('prayerNotifications.choice.minutes', { minutes: s.cuma.silenceMinutes })}
                                    >
                                        <Pills
                                            options={CUMA_SILENCE_OPTIONS}
                                            value={s.cuma.silenceMinutes}
                                            onChange={silenceMinutes => update({ ...s, cuma: { ...s.cuma, silenceMinutes } })}
                                            format={String}
                                        />
                                    </Choice>
                                )}
                            </>
                        )}
                    </View>
                )}
            </View>
        );
    };

    const missedSummary = PRAYER_KEYS
        .map((key, index) => ({ key, count: missed.filter(entry => entry.index === index).length }))
        .filter(entry => entry.count > 0)
        .map(entry => `${t(`prayerNotifications.kazaLabels.${entry.key}`)} ${entry.count}`)
        .join(', ');

    return (
        <View style={common.container}>
            <AppHeader
                title={t('prayerNotifications.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                {/* Where the times come from */}
                <View ref={guideTarget('prayer-notification-settings-location')} collapsable={false} style={styles.group}>
                    <TouchableOpacity
                        style={styles.locationRow}
                        onPress={() => setLocationPicker(true)}
                        accessibilityRole="button"
                        accessibilityLabel={t('prayerTimesScreen.selectLocation')}
                    >
                        <View style={styles.iconWrap}>
                            <MapPin size={16} color={iconColor} />
                        </View>
                        <Text style={[styles.locationName, common.flex1]}>{formatLocationName(location)}</Text>
                        <ChevronDown size={18} color={iconColor} />
                    </TouchableOpacity>
                    <SettingItem
                        title={t('prayerTimesScreen.travelModeTitle')}
                        value={travelOn}
                        onValueChange={toggleTravelMode}
                        icon={<Plane size={16} color={iconColor} />}
                        iconColor={iconColor}
                        theme={theme}
                    />
                    <ValueRow
                        icon={SunMoon}
                        title={t('screenTitles.prayerMethod')}
                        note={t(`prayerMethods.names.${usedMethod ?? chosenMethod}`)}
                        onPress={() => navigation.navigate('PrayerMethod')}
                        linkProps={screenLinkProps}
                    />
                </View>

                <MethodNotice chosen={chosenMethod} used={usedMethod} />
                {notifyProblem && <NoticeLine text={t(notifyProblem === 'tooFar' ? 'prayerTimesScreen.cannotNotify' : 'prayerTimesScreen.lateYatsi')} />}

                {!supported && (
                    <View style={[styles.group, styles.appOnly]}>
                        <Text style={[common.text, common.textCenter]}>{t('prayerNotifications.appOnly')}</Text>
                    </View>
                )}

                {supported && settings && (
                    <>
                        {notices.length > 0 && (
                            <View style={[styles.group, styles.notice]}>
                                {notices.map(notice => (
                                    <View key={notice.key} style={styles.noticeItem}>
                                        <View style={[common.row, common.gapSm]}>
                                            <notice.icon size={18} color={theme.warning} />
                                            <Text style={styles.noticeTitle}>{notice.title}</Text>
                                        </View>
                                        <Text style={styles.noticeMessage}>{notice.message}</Text>
                                        <AppButton title={notice.button} size="small" onPress={notice.onPress} />
                                    </View>
                                ))}
                            </View>
                        )}

                        <Text style={common.groupLabel}>{t('prayerNotifications.alertsTitle')}</Text>
                        <View style={styles.group}>
                            {PRAYER_KEYS.map((key, index) => renderPrayer(settings, key, index))}
                        </View>

                        {/* The desktop's notifications have no answer buttons, and none of the other options apply there */}
                        {Platform.OS !== 'web' && (
                            <>
                                <Text style={common.groupLabel}>{t('prayerNotifications.optionsTitle')}</Text>
                                <View style={styles.group}>
                                    <SettingItem
                                        title={t('prayerNotifications.kazaTitle')}
                                        warning={settings.kaza.enabled && missedSummary ? t('prayerNotifications.kazaPending', { list: missedSummary }) : undefined}
                                        value={settings.kaza.enabled}
                                        onValueChange={enabled => update({ ...settings, kaza: { enabled } })}
                                        icon={<CheckCircle2 size={16} color={iconColor} />}
                                        iconColor={iconColor}
                                        theme={theme}
                                    />
                                    {IS_ANDROID && (
                                        <SettingItem
                                            title={t('prayerNotifications.fullScreenTitle')}
                                            value={settings.fullScreen}
                                            onValueChange={fullScreen => update({ ...settings, fullScreen })}
                                            icon={<Maximize2 size={16} color={iconColor} />}
                                            iconColor={iconColor}
                                            theme={theme}
                                        />
                                    )}
                                    {/* The ongoing countdown: a notification on Android, a Live Activity on iOS */}
                                    {isOngoingNotificationSupported() && (
                                        <>
                                            <SettingItem
                                                title={t(Platform.OS === 'ios' ? 'prayerNotifications.ongoingTitleIos' : 'prayerNotifications.ongoingTitle')}
                                                description={Platform.OS === 'ios' ? t('prayerNotifications.ongoingDescriptionIos') : undefined}
                                                value={settings.ongoing}
                                                onValueChange={value => update({ ...settings, ongoing: value })}
                                                icon={<BellRing size={16} color={iconColor} />}
                                                iconColor={iconColor}
                                                theme={theme}
                                            />
                                            {settings.ongoing && IS_ANDROID && (
                                                <OngoingStylePicker
                                                    value={settings.ongoingStyle}
                                                    location={formatLocationName(location)}
                                                    onChange={ongoingStyle => update({ ...settings, ongoingStyle })}
                                                />
                                            )}
                                        </>
                                    )}
                                </View>
                            </>
                        )}

                        <Text style={common.groupLabel}>{t('prayerNotifications.fastingTitle')}</Text>
                        <View ref={guideTarget('prayer-notification-settings-fasting')} collapsable={false} style={styles.group}>
                            <SettingItem
                                title={t('prayerNotifications.ramadanTitle')}
                                value={settings.fasting.ramadan}
                                onValueChange={ramadan => update({ ...settings, fasting: { ...settings.fasting, ramadan } })}
                                icon={<Moon size={16} color={iconColor} />}
                                iconColor={iconColor}
                                theme={theme}
                            />
                            <SettingItem
                                title={t('prayerNotifications.fastingModeTitle')}
                                value={settings.fasting.mode}
                                onValueChange={mode => update({ ...settings, fasting: { ...settings.fasting, mode } })}
                                icon={<UtensilsCrossed size={16} color={iconColor} />}
                                iconColor={iconColor}
                                theme={theme}
                            />
                            {((settings.fasting.ramadan && ramadanNear) || settings.fasting.mode) && (
                                <Choice icon={UtensilsCrossed} label={t('prayerNotifications.sahurBefore')} value={settings.fasting.sahurBefore ? t('prayerNotifications.choice.beforeImsak', { minutes: settings.fasting.sahurBefore }) : t('prayerNotifications.choice.off')}>
                                    <Pills
                                        options={SAHUR_BEFORE_OPTIONS}
                                        value={settings.fasting.sahurBefore}
                                        onChange={sahurBefore => update({ ...settings, fasting: { ...settings.fasting, sahurBefore } })}
                                        format={minutesOrOff}
                                    />
                                </Choice>
                            )}
                        </View>

                        <Text style={common.groupLabel}>{t('specialDays.settings.sectionTitle')}</Text>
                        <View style={styles.group}>
                            <SettingItem
                                title={t('specialDays.settings.enabledTitle')}
                                value={settings.specialDays.enabled}
                                onValueChange={enabled => updateSpecialDays({ enabled, categories: { kandil: enabled, bayram: enabled, blessed: enabled } })}
                                icon={<MoonStar size={16} color={iconColor} />}
                                iconColor={iconColor}
                                theme={theme}
                            />
                            {settings.specialDays.enabled && (
                                <>
                                    <Choice icon={CalendarClock} label={t('specialDays.settings.leadLabel')} value={settings.specialDays.leadDays ? t('prayerNotifications.choice.daysBefore', { count: settings.specialDays.leadDays }) : t('prayerNotifications.choice.off')}>
                                        <Pills
                                            options={SPECIAL_DAY_LEAD_OPTIONS}
                                            value={settings.specialDays.leadDays}
                                            onChange={leadDays => updateSpecialDays({ leadDays })}
                                            format={minutesOrOff}
                                        />
                                    </Choice>
                                </>
                            )}
                        </View>

                        <Text style={common.groupLabel}>{t('prayerNotifications.mySoundsTitle')}</Text>
                        <View style={styles.group}>
                            {settings.sounds.map(sound => (
                                <View key={sound.name} style={styles.soundRow}>
                                    <View style={styles.iconWrap}>
                                        <Music size={16} color={iconColor} />
                                    </View>
                                    <Text style={[common.text, common.flex1]} numberOfLines={1}>{sound.label}</Text>
                                    <RowIconButton
                                        icon={playing === sound.name ? Square : Play}
                                        filled
                                        onPress={() => togglePreview(sound.name)}
                                        accessibilityLabel={t(playing === sound.name ? 'prayerNotifications.stopSound' : 'prayerNotifications.playSound')}
                                    />
                                    <RowIconButton
                                        icon={Trash2}
                                        color={theme.error}
                                        onPress={() => removeSound(sound.name)}
                                        accessibilityLabel={t('prayerNotifications.deleteSound')}
                                    />
                                </View>
                            ))}
                            <TouchableOpacity ref={guideTarget('prayer-notification-settings-sound')} style={styles.addRow} onPress={addSound} activeOpacity={0.7} accessibilityRole="button">
                                <View style={styles.iconWrap}>
                                    <Plus size={16} color={iconColor} />
                                </View>
                                <Text style={[common.textAccent, common.flex1]}>{t('prayerNotifications.addSound')}</Text>
                            </TouchableOpacity>
                        </View>
                        {Platform.OS === 'ios' && (
                            <Text style={styles.footnote}>{t('prayerNotifications.mySoundsNoteIos')}</Text>
                        )}
                    </>
                )}
            </ScrollView>

            {locationPicker && (
                <PrayerLocationPicker
                    currentId={location.id}
                    onSelect={(picked) => {
                        updateSettings({ prayerLocation: prayerLocationSetting(picked, appSettings.prayerLocation) });
                        // A city picked by hand would be overridden by travel mode's next check
                        void setTravelMode(false);
                        setTravelOn(false);
                        setLocationPicker(false);
                    }}
                    onClose={() => setLocationPicker(false)}
                />
            )}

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
