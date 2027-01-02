import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BellRing, Check, ChevronLeft, ChevronRight, Languages, LocateFixed, MousePointerClick, Palette, Type } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { HomeCardSwitches } from '@/components/HomeCardSwitches';
import { PrayerLocationPicker } from '@/components/PrayerLocationPicker';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { prayerLocationSetting } from '@/services/prayerPlace';
import { QuickThemeSetting } from '@/components/QuickThemeSetting';
import { ReciterPickerModal } from '@/components/ReciterPickerModal';
import { RoseOrnament } from '@/components/Rose';
import { ScrollView } from '@/components/Scrollable';
import { SettingItem } from '@/components/SettingItem';
import { TranslationPickerModal } from '@/components/TranslationPickerModal';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useStatusAreaColor } from '@/contexts/StatusAreaContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { isAvailableTool, MENU_TOOLS } from '@/data/menuTools';
import { useDownloadData } from '@/hooks/useDownloadData';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { useTestingTools } from '@/hooks/useTestingTools';
import {
    detectPrayerLocation, getNotificationSettings, isPrayerNotificationSupported, PRAYER_KEYS, PrayerLocation,
    PrayerNotificationSettings, requestNotificationPermission, saveNotificationSettings, syncPrayerNotifications,
} from '@/services/prayerTimes';
import { getPackForTranslation, isPackInstalled } from '@/services/translationPacks';
import { FONT_SIZES, LINE_HEIGHTS, RADIUS, SPACING, Theme } from '@/theme';
import { formatLocationName } from '@/utils/placeNames';

const STEPS = ['look', 'shortcuts', 'reading', 'prayer', 'home'] as const;
type Step = (typeof STEPS)[number];

/** The tools shown to a newcomer; the picked ones become the main menu's shortcuts */
const FEATURES = [
    'quran-page', 'tafsir', 'verse-finder', 'memorization', 'hatim', 'prayer-times', 'qibla', 'hadiths', 'zikirmatik', 'umrah',
].filter(isAvailableTool);

// Leaving for another page (a reciter's downloads) and coming back continues the first launch's tour where it was
let firstRunStep = 0;
let menuCleared = false;

interface WelcomeScreenProps {
    /** The first launch: starts from a plain main menu. Reopened later, the tour only shows what is set */
    firstRun: boolean;
    onDone: () => void;
    onSignIn: () => void;
}

/** The first launch's tour: look and language, the main tools, reading, prayer times and what the main menu shows */
export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ firstRun, onDone, onSignIn }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { updateSettings } = useSettings();
    const [index, setIndex] = useState(firstRun ? firstRunStep : 0);
    const step = STEPS[index];
    const last = index === STEPS.length - 1;
    useStatusAreaColor(theme.background);

    useEffect(() => {
        if (!firstRun || menuCleared) return;
        menuCleared = true;
        updateSettings({ hideDailyHadith: true, hideDailySiyer: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const go = (to: number) => {
        if (firstRun) firstRunStep = to;
        setIndex(to);
    };

    useEffect(() => {
        if (Platform.OS !== 'android' || index === 0) return;
        const handler = BackHandler.addEventListener('hardwareBackPress', () => {
            go(index - 1);
            return true;
        });
        return () => handler.remove();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [index]);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <View style={styles.top}>
                <View style={styles.side}>
                    {index > 0 && (
                        <TouchableOpacity style={styles.topButton} onPress={() => go(index - 1)} accessibilityRole="button" accessibilityLabel={t('welcome.back')}>
                            <ChevronLeft size={24} color={theme.textSecondary} />
                        </TouchableOpacity>
                    )}
                </View>
                <View
                    style={styles.marks}
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={t('welcome.progress', { step: index + 1, total: STEPS.length })}
                >
                    {STEPS.map((name, i) => (
                        <View key={name} style={[common.diamondMark, { borderColor: i <= index ? theme.accent : theme.border }, i <= index && styles.markDone]} />
                    ))}
                </View>
                <View style={[styles.side, styles.sideEnd]}>
                    {!last && (
                        <TouchableOpacity style={styles.topButton} onPress={onDone} accessibilityRole="button">
                            <Text style={styles.skip}>{t('welcome.skip')}</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            <ScrollView key={step} style={common.flex1} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                {step === 'look' && <RoseOrnament />}
                <Text style={styles.title} accessibilityRole="header">{t(`welcome.titles.${step}`)}</Text>
                <StepBody step={step} />
            </ScrollView>

            <View style={styles.bottom}>
                <AppButton title={t(last ? 'welcome.start' : 'welcome.next')} size="large" onPress={last ? onDone : () => go(index + 1)} />
                {index === 0 && firstRun && <AppButton title={t('welcome.signIn')} variant="ghost" onPress={onSignIn} />}
            </View>
        </SafeAreaView>
    );
};

const StepBody: React.FC<{ step: Step }> = ({ step }) => {
    const { common } = useTheme();
    switch (step) {
        case 'look': return <LookStep />;
        case 'shortcuts': return <ShortcutsStep />;
        case 'reading': return <ReadingStep />;
        case 'prayer': return <PrayerStep />;
        case 'home': return <View style={common.groupCard}><HomeCardSwitches /></View>;
    }
};

const LookStep: React.FC = () => {
    const { common } = useTheme();
    const { t, i18n } = useTranslation();

    return (
        <>
            <Text style={common.groupLabel}>{t('welcome.language')}</Text>
            <View style={common.segmented} accessibilityRole="tablist">
                {(['tr', 'en'] as const).map(code => {
                    const active = i18n.language === code;
                    return (
                        <TouchableOpacity
                            key={code}
                            style={[common.segment, active && common.segmentActive]}
                            onPress={() => void i18n.changeLanguage(code)}
                            activeOpacity={0.8}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                        >
                            <Text style={[common.segmentText, active && common.segmentTextActive]}>{t(`welcome.languages.${code}`)}</Text>
                            {active && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
            <QuickThemeSetting />
        </>
    );
};

const ShortcutsStep: React.FC = () => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const shortcuts = useMenuShortcuts();
    const { isTesting } = useTestingTools();

    return (
        <View style={styles.features}>
            {FEATURES.filter(id => !isTesting(id)).map(id => {
                const { Icon, titleKey, tone } = MENU_TOOLS[id];
                const picked = shortcuts.isPinned(id);
                const full = shortcuts.isFull && !picked;
                return (
                    <TouchableOpacity
                        key={id}
                        style={[styles.feature, picked && styles.featurePicked, full && common.disabled]}
                        onPress={() => shortcuts.toggle(id)}
                        disabled={full}
                        activeOpacity={0.8}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: picked, disabled: full }}
                    >
                        <View style={styles.featureHead}>
                            <Icon size={24} color={tone === 'quran' ? theme.iconPrimary : theme.accent} />
                            {picked && <Check size={18} color={theme.accent} strokeWidth={3} />}
                        </View>
                        <Text style={common.textStrong}>{t(titleKey)}</Text>
                        <Text style={styles.featureNote}>{t(`welcome.features.${id}`)}</Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const ReadingStep: React.FC = () => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const { settings, updateSettings, availableTranslations, availableReciters } = useSettings();
    const { isDataAvailable } = useDataAvailability();
    // The browser reloads after downloading, which would break the tour off: there the reading pages ask for it
    const offersDownload = Platform.OS !== 'web' && !isDataAvailable;
    const download = useDownloadData({ isDataAvailable: !offersDownload });
    const [picking, setPicking] = useState<'translation' | 'reciter' | null>(null);

    const translations = availableTranslations
        .filter(name => !getPackForTranslation(name) || isPackInstalled(name))
        .map(name => ({ id: name, label: name }));
    const chooseTranslation = (name: string) => updateSettings({
        favoriteTranslation: name,
        ...(!settings.selectedTranslations.includes(name) && { selectedTranslations: [name, ...settings.selectedTranslations] }),
    });
    const size = Math.round(download.totalBytes / 1e6);
    const downloadTitle = download.downloading
        ? t('welcome.downloading', { percent: Math.round(download.downloadProgress) })
        : size > 0 ? t('welcome.downloadSize', { size }) : t('welcome.download');

    return (
        <>
            <View style={[common.groupCard, common.mbMd]}>
                <ChoiceRow label={t('welcome.translation')} value={settings.favoriteTranslation} onPress={() => setPicking('translation')} />
                <ChoiceRow
                    label={t('welcome.reciter')}
                    value={availableReciters.find(reciter => reciter.id === settings.selectedReciter)?.name ?? ''}
                    onPress={() => setPicking('reciter')}
                />
                <SettingItem
                    title={t('settingsScreen.items.transliterationTitle')}
                    value={settings.showTransliteration}
                    onValueChange={value => updateSettings({ showTransliteration: value })}
                    icon={<Type size={18} color={theme.iconPrimary} />}
                    theme={theme}
                />
                <SettingItem
                    title={t('settingsScreen.items.wordTranslationsTitle')}
                    value={settings.showWordTranslations}
                    onValueChange={value => updateSettings({ showWordTranslations: value })}
                    icon={<Languages size={18} color={theme.iconPrimary} />}
                    theme={theme}
                />
                <SettingItem
                    title={t('settingsScreen.items.inlineWordTranslationsTitle')}
                    value={settings.inlineWordTranslations}
                    onValueChange={value => updateSettings({ inlineWordTranslations: value })}
                    icon={<MousePointerClick size={18} color={theme.iconPrimary} />}
                    theme={theme}
                />
                <SettingItem
                    title={t('settingsScreen.items.tajweedColorsTitle')}
                    value={settings.tajweedColors}
                    onValueChange={value => updateSettings({ tajweedColors: value })}
                    icon={<Palette size={18} color={theme.iconPrimary} />}
                    theme={theme}
                />
            </View>
            {offersDownload && (
                <>
                    <AppButton title={downloadTitle} variant="outline" disabled={download.downloading} onPress={() => void download.handleDownloadData()} />
                    {!download.downloading && download.downloadStatus !== '' && (
                        <Text style={[common.smallText, common.textCenter]}>{download.downloadStatus}</Text>
                    )}
                </>
            )}
            <TranslationPickerModal
                visible={picking === 'translation'}
                title={t('welcome.translation')}
                options={translations}
                selectedId={settings.favoriteTranslation}
                onSelect={chooseTranslation}
                onClose={() => setPicking(null)}
            />
            <ReciterPickerModal visible={picking === 'reciter'} onClose={() => setPicking(null)} />
        </>
    );
};

const PrayerStep: React.FC = () => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const [picking, setPicking] = useState(false);
    const [locating, setLocating] = useState(false);
    const [notifications, setNotifications] = useState<PrayerNotificationSettings | null>(null);
    // Turning the switch off and on again brings back the prayers that were chosen one by one
    const chosenAlerts = useRef<PrayerNotificationSettings['alerts'] | null>(null);
    const location = usePrayerLocation();

    useEffect(() => {
        if (!isPrayerNotificationSupported()) return;
        getNotificationSettings().then(saved => {
            if (saved.alerts.some(alert => alert.atTime)) chosenAlerts.current = saved.alerts;
            setNotifications(saved);
        }).catch(() => { });
    }, []);

    const choose = (selected: PrayerLocation) => {
        updateSettings({ prayerLocation: prayerLocationSetting(selected, settings.prayerLocation) });
        setPicking(false);
    };

    const locate = async () => {
        setLocating(true);
        try {
            const result = await detectPrayerLocation();
            if (result.status === 'found') choose(result.location);
            else if (result.status === 'denied') Alert.alert(t('prayerTimesScreen.permissionDeniedTitle'), t('prayerTimesScreen.permissionDeniedMessage'));
            else Alert.alert(t('prayerTimesScreen.locationNotFoundTitle'), t('prayerTimesScreen.locationNotFoundMessage'));
        } catch (error) {
            console.error('Error getting location:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerTimesScreen.locationErrorMessage'));
        } finally {
            setLocating(false);
        }
    };

    const setAlerts = async (on: boolean) => {
        if (!notifications) return;
        const alerts = on && chosenAlerts.current
            ? chosenAlerts.current
            // Güneş is the end of a prayer's time, not the start of one
            : notifications.alerts.map((alert, i) => ({ ...alert, atTime: on && PRAYER_KEYS[i] !== 'gunes' }));
        const next = { ...notifications, alerts };
        try {
            if (on && !(await requestNotificationPermission())) {
                Alert.alert(t('prayerNotifications.permissionTitle'), t('prayerNotifications.permissionMessage'));
                return;
            }
            setNotifications(next);
            await saveNotificationSettings(next);
            await syncPrayerNotifications(location, t, i18n.language);
        } catch (error) {
            console.error('Error applying prayer notification settings:', error);
            Alert.alert(t('prayerTimesScreen.errorTitle'), t('prayerNotifications.errorMessage'));
        }
    };

    return (
        <>
            <View style={[common.groupCard, common.mbMd]}>
                <ChoiceRow label={t('welcome.location')} value={formatLocationName(location)} onPress={() => setPicking(true)} />
                {notifications && (
                    <SettingItem
                        title={t('welcome.alerts')}
                        value={notifications.alerts.some(alert => alert.atTime)}
                        onValueChange={on => void setAlerts(on)}
                        icon={<BellRing size={18} color={theme.iconPrimary} />}
                        theme={theme}
                    />
                )}
            </View>
            <AppButton
                title={t('welcome.locate')}
                variant="outline"
                icon={<LocateFixed size={18} color={theme.primary} />}
                loading={locating}
                onPress={() => void locate()}
            />
            {picking && <PrayerLocationPicker currentId={location.id} onSelect={choose} onClose={() => setPicking(false)} />}
        </>
    );
};

/** A setting picked from a list of its own: what it is, what is chosen */
const ChoiceRow: React.FC<{ label: string; value: string; onPress: () => void }> = ({ label, value, onPress }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity style={styles.choice} onPress={onPress} activeOpacity={0.6} accessibilityRole="button">
            <View style={common.flex1}>
                <Text style={common.smallText}>{label}</Text>
                <Text style={common.textStrong}>{value}</Text>
            </View>
            <ChevronRight size={18} color={theme.accent} />
        </TouchableOpacity>
    );
};

const COLUMN = { width: '100%', maxWidth: 560, alignSelf: 'center' } as const;

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    top: {
        ...COLUMN,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: SPACING.sm,
        paddingTop: SPACING.sm,
    },
    side: { flex: 1, alignItems: 'flex-start' },
    sideEnd: { alignItems: 'flex-end' },
    topButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
    skip: { fontSize: FONT_SIZES.medium, color: theme.textSecondary },
    marks: { flexDirection: 'row', gap: SPACING.md },
    markDone: { backgroundColor: theme.accent },
    content: { ...COLUMN, padding: SPACING.md, paddingBottom: SPACING.xl },
    // The translations' serif, for the one line each step opens with
    title: {
        ...common.mealText,
        fontSize: FONT_SIZES.xlarge,
        lineHeight: FONT_SIZES.xlarge * 1.4,
        textAlign: 'center',
        marginBottom: SPACING.lg,
    },
    bottom: { ...COLUMN, padding: SPACING.md, gap: SPACING.xs },
    features: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
    feature: {
        ...common.groupCard,
        // Two to a row, whatever the gap takes
        flexBasis: '46%',
        flexGrow: 1,
        padding: SPACING.md,
        borderRadius: RADIUS.md,
    },
    featurePicked: { borderColor: theme.accent },
    featureHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: SPACING.sm },
    featureNote: { fontSize: FONT_SIZES.small, lineHeight: LINE_HEIGHTS.small, color: theme.textSecondary, marginTop: SPACING.xs },
    choice: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
});
