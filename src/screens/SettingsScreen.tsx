import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    Volume2,
    Repeat,
    Eye,
    PenLine,
    Type,
    MousePointerClick,
    Radical,
    FileText,
    Hash,
    PenTool,
    Languages,
    HardDrive,
    Highlighter,
    BellRing,
    LayoutGrid,
    BookOpenText,
    Smartphone,
    Palette,
    Zap,
    PictureInPicture2,
    History, Quote,
    BookMarked,
    Landmark,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { getStoredDataVersion } from '@/data/quranData';
import { DOWNLOAD_KEYS, useDownloads } from '@/services/downloads';
import {
    getPackForTranslation,
    installPack,
    isPackInstalled,
    loadInstalledPacks,
    onPacksChanged,
    TranslationPack,
} from '@/services/translationPacks';
import { AppHeader } from '@/components/AppHeader';
import { guideTarget } from '@/services/guide';
import { ReciterSelector } from '@/components/ReciterSelector';
import { QuickThemeSetting } from '@/components/QuickThemeSetting';
import { CollapsibleSettingsSection } from '@/components/CollapsibleSettingsSection';
import { SettingItem } from '@/components/SettingItem';
import { AppUpdateSettingsRow } from '@/components/AppUpdateSettingsRow';
import { ArabicFontPicker } from '@/components/ArabicFontPicker';
import { TranslationsSection } from '@/components/TranslationsSection';
import { SPACING } from '@/theme';
import { areWidgetsSupported, isPrayerNotificationSupported } from '@/services/prayerTimes';
import { WidgetSettingsSection } from '@/components/WidgetSettingsSection';
import { AppIconSettingsSection } from '@/components/AppIconSettingsSection';
import { TafsirSettingsSection } from '@/components/TafsirSettingsSection';
import { TajweedLegendRow } from '@/components/TajweedLegend';
import { PageAudioModeSetting } from '@/components/PageAudioModeSetting';

interface SettingsScreenProps {
    navigation: any;
}

// Chrome's automatic PiP opens the subtitle window, so its switch only shows where Document PiP exists
const hasDocumentPip = Platform.OS === 'web' && typeof window !== 'undefined' && 'documentPictureInPicture' in window;

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ navigation }) => {
    const { settings, updateSettings, availableTranslations } = useSettings();
    const { theme, common } = useTheme();
    // Every settings icon takes the app's ink green; the section titles already tell them apart
    const iconColor = theme.iconPrimary;
    const { t } = useTranslation();
    // Word roots only show up in the word translation views: without either one the switch is off and locked
    // (the saved choice is kept, so it is back as before once a view is turned on again)
    const wordViewsOff = !settings.showWordTranslations && !settings.inlineWordTranslations;
    const styles = useTheme().common;
    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
        audio: false,
        display: false,
        fonts: false,
        translations: false,
        tafsir: false,
        widgets: false,
        appIcon: false,
    });
    const [dataVersion, setDataVersion] = useState<string | null>(null);
    const downloads = useDownloads();
    // Re-render when a translation pack is installed (the list shows which ones still need downloading)
    const [, setPacksVersion] = useState(0);
    React.useEffect(() => {
        void loadInstalledPacks().then(() => setPacksVersion(v => v + 1));
        return onPacksChanged(() => setPacksVersion(v => v + 1));
    }, []);

    React.useEffect(() => {
        const checkVersion = async () => {
            const version = await getStoredDataVersion();
            setDataVersion(version);
        };
        void checkVersion();
    }, []);

    const filteredTranslations = React.useMemo(() => {
        if (dataVersion && Number.parseFloat(dataVersion) >= 3.1) {
            return availableTranslations;
        }
        // Filter out Kurdish translations if version < 3.1
        return availableTranslations.filter(name =>
            name !== 'Diyanet İşleri Kürtçe Meali (Latin)' &&
            name !== 'Diyanet İşleri Kürtçe Meali (Arapça)' &&
            name !== 'Ömer Çelik Meali'
        );
    }, [availableTranslations, dataVersion]);

    const toggleSection = (sectionKey: string) => {
        setExpandedSections(prev => ({
            ...prev,
            [sectionKey]: !prev[sectionKey]
        }));
    };

    // Choosing a translation that is a downloadable pack fetches it first; the choice is only made once it is on the device
    const latestSettings = React.useRef(settings);
    latestSettings.current = settings;

    const downloadPack = async (pack: TranslationPack) => {
        const done = await downloads.start(DOWNLOAD_KEYS.translation(pack.id), (onProgress, signal) =>
            installPack(pack, fraction => onProgress({ progress: Math.round(fraction * 100) }), signal));
        if (done) {
            const current = latestSettings.current;
            if (!current.selectedTranslations.includes(pack.name)) {
                updateSettings({ selectedTranslations: [...current.selectedTranslations, pack.name] });
            }
            return;
        }
        // Failed: the selection stays as it was, and the user can try again
        Alert.alert(
            t('settingsScreen.translations.downloadFailedTitle'),
            t('settingsScreen.translations.downloadFailedMessage', { name: pack.name }),
            [
                { text: t('settingsScreen.translations.cancel'), style: 'cancel' },
                { text: t('settingsScreen.translations.retry'), onPress: () => downloadPack(pack) },
            ]
        );
    };

    // Not memoized: the download progress and the installed packs change without the list changing
    const translationNotes = (() => {
        const notes: Record<string, string> = {};
        for (const name of filteredTranslations) {
            const pack = getPackForTranslation(name);
            if (!pack || isPackInstalled(name)) continue;
            const key = DOWNLOAD_KEYS.translation(pack.id);
            const progress = downloads.progressOf(key);
            notes[name] = progress !== null
                ? t('settingsScreen.translations.packDownloading', { percent: progress })
                : downloads.errorOf(key)
                    ? t('settingsScreen.translations.packFailed')
                    : t('settingsScreen.translations.packSize', { size: (pack.bytes / 1e6).toFixed(1) });
        }
        return notes;
    })();

    const toggleTranslation = (translationName: string) => {
        const currentTranslations = settings.selectedTranslations;
        const pack = getPackForTranslation(translationName);
        if (pack && !currentTranslations.includes(translationName) && !isPackInstalled(translationName)) {
            if (downloads.progressOf(DOWNLOAD_KEYS.translation(pack.id)) === null) void downloadPack(pack);
            return;
        }
        let newTranslations;
        let newFavorite = settings.favoriteTranslation;

        if (currentTranslations.includes(translationName)) {
            if (currentTranslations.length <= 1) {
                Alert.alert(
                    t('settingsScreen.minSelectedTranslationTitle'),
                    t('settingsScreen.minSelectedTranslationMessage'),
                    [{ text: t('settingsScreen.ok'), style: 'default' }]
                );
                return;
            }
            newTranslations = currentTranslations.filter((name: string) => name !== translationName);

            // Eğer kaldırılan meal favori ise, yeni favori belirle
            if (settings.favoriteTranslation === translationName) {
                newFavorite = newTranslations[0]; // İlk kalan meal'i favori yap
            }
        } else {
            newTranslations = [...currentTranslations, translationName];
        }

        updateSettings({
            selectedTranslations: newTranslations,
            favoriteTranslation: newFavorite
        });
    };

    const toggleFavoriteTranslation = (translationName: string) => {
        if (settings.favoriteTranslation === translationName) {
            const newFavorite = settings.selectedTranslations[0];
            updateSettings({ favoriteTranslation: newFavorite });
        } else {
            updateSettings({ favoriteTranslation: translationName });
        }
    };

    const selectAllTranslations = () => {
        // Translations that still need downloading are left out, so "select all" never starts downloads
        updateSettings({ selectedTranslations: filteredTranslations.filter(name => !getPackForTranslation(name) || isPackInstalled(name)) });
    };

    const selectDefaultTranslations = () => {
        const defaults = [
            'Kur\'an Yolu (Diyanet İşleri)',
            'Elmalılı Meali (Orijinal)',
            'Ali Bulaç Meali'
        ];
        updateSettings({
            selectedTranslations: defaults,
            // The favorite has to stay one of the selected translations
            ...(defaults.includes(settings.favoriteTranslation) ? {} : { favoriteTranslation: defaults[0] }),
        });
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={styles.container}>
            <AppHeader
                title={t('settingsScreen.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView
                style={common.flex1}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xl }}
            >
                <View ref={guideTarget('settings-theme')} collapsable={false}>
                    <QuickThemeSetting />
                </View>

                <View ref={guideTarget('settings-audio')} collapsable={false}>
                    <CollapsibleSettingsSection
                        title={t('settingsScreen.sections.audioTitle')}
                        icon={Volume2}
                        color={iconColor}
                        expanded={expandedSections.audio}
                        onToggle={() => toggleSection('audio')}
                    >
                        <SettingItem
                            title={t('settingsScreen.items.autoplayTitle')}
                            value={settings.autoplayEnabled}
                            onValueChange={(value) => updateSettings({ autoplayEnabled: value })}
                            icon={<Repeat size={17} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                        <PageAudioModeSetting iconColor={iconColor} />
                        <SettingItem
                            title={t('settingsScreen.items.wordTrackingTitle')}
                            warning={t('settingsScreen.items.wordTrackingWarning')}
                            value={settings.wordTrackingEnabled}
                            onValueChange={(value) => updateSettings({ wordTrackingEnabled: value })}
                            icon={<Highlighter size={17} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                        {hasDocumentPip && (
                            <SettingItem
                                title={t('settingsScreen.items.autoPipTitle')}
                                value={settings.autoPipEnabled}
                                onValueChange={(value) => updateSettings({ autoPipEnabled: value })}
                                icon={<PictureInPicture2 size={17} color={iconColor} />}
                                iconColor={iconColor}
                                theme={theme}
                            />
                        )}
                        <ReciterSelector />
                    </CollapsibleSettingsSection>
                </View>

                <View ref={guideTarget('settings-display')} collapsable={false}>
                    <CollapsibleSettingsSection
                        title={t('settingsScreen.sections.displayTitle')}
                        icon={Eye}
                        color={iconColor}
                        expanded={expandedSections.display}
                        onToggle={() => toggleSection('display')}
                    >
                        <SettingItem
                            title={t('settingsScreen.items.menuShortcutsTitle')}
                            value={!settings.hideMenuShortcuts}
                            onValueChange={(value) => updateSettings({ hideMenuShortcuts: !value })}
                            icon={<Zap size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.dailyHadithTitle')}
                            value={!settings.hideDailyHadith}
                            onValueChange={(value) => updateSettings({ hideDailyHadith: !value })}
                            icon={<Quote size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.dailySiyerTitle')}
                            value={!settings.hideDailySiyer}
                            onValueChange={(value) => updateSettings({ hideDailySiyer: !value })}
                            icon={<History size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('floatingButton.resumeSetting')}
                            value={!settings.hideResumeButton}
                            onValueChange={value => updateSettings({ hideResumeButton: !value })}
                            icon={<BookMarked size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('floatingButton.reminderSetting')}
                            value={!settings.hidePrayerReminder}
                            onValueChange={value => updateSettings({ hidePrayerReminder: !value })}
                            icon={<Landmark size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.transliterationTitle')}
                            value={settings.showTransliteration}
                            onValueChange={(value) => updateSettings({ showTransliteration: value })}
                            icon={<PenLine size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.wordTranslationsTitle')}
                            value={settings.showWordTranslations}
                            onValueChange={(value) => updateSettings({ showWordTranslations: value })}
                            icon={<Type size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.inlineWordTranslationsTitle')}
                            value={settings.inlineWordTranslations}
                            onValueChange={(value) => updateSettings({ inlineWordTranslations: value })}
                            icon={<MousePointerClick size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.wordRootsTitle')}
                            warning={wordViewsOff ? t('settingsScreen.items.wordRootsWarning') : undefined}
                            warningTone="error"
                            disabled={wordViewsOff}
                            value={settings.showWordRoots && !wordViewsOff}
                            onValueChange={(value) => updateSettings({ showWordRoots: value })}
                            icon={<Radical size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.tajweedColorsTitle')}
                            value={settings.tajweedColors}
                            onValueChange={(value) => updateSettings({ tajweedColors: value })}
                            icon={<Palette size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                        {/* The color legend, while the colors are on */}
                        {settings.tajweedColors && <TajweedLegendRow iconColor={iconColor} />}

                        <SettingItem
                            title={t('settingsScreen.items.paginatedViewTitle')}
                            value={settings.usePaginatedView}
                            onValueChange={(value) => updateSettings({ usePaginatedView: value })}
                            icon={<FileText size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />

                        <SettingItem
                            title={t('settingsScreen.items.arabicVerseNumbersTitle')}
                            value={settings.verseNumberStyle === 'arabic'}
                            onValueChange={(value) => updateSettings({ verseNumberStyle: value ? 'arabic' : 'latin' })}
                            icon={<Hash size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                    </CollapsibleSettingsSection>
                </View>

                <CollapsibleSettingsSection
                    title={t('settingsScreen.sections.fontsTitle')}
                    icon={PenTool}
                    color={iconColor}
                    expanded={expandedSections.fonts}
                    onToggle={() => toggleSection('fonts')}
                >
                    <ArabicFontPicker settings={settings} updateSettings={updateSettings} />
                </CollapsibleSettingsSection>

                <View ref={guideTarget('settings-translations')} collapsable={false}>
                    <CollapsibleSettingsSection
                        title={t('settingsScreen.sections.translationsTitle')}
                        icon={Languages}
                        color={iconColor}
                        expanded={expandedSections.translations}
                        onToggle={() => toggleSection('translations')}
                    >
                        <TranslationsSection
                            translations={filteredTranslations}
                            selectedTranslations={settings.selectedTranslations}
                            favoriteTranslation={settings.favoriteTranslation}
                            onToggleTranslation={toggleTranslation}
                            onToggleFavorite={toggleFavoriteTranslation}
                            onSelectAll={selectAllTranslations}
                            onSelectDefault={selectDefaultTranslations}
                            notes={translationNotes}
                        />
                    </CollapsibleSettingsSection>
                </View>

                <CollapsibleSettingsSection
                    title={t('tafsir.settingsTitle')}
                    icon={BookOpenText}
                    color={iconColor}
                    expanded={expandedSections.tafsir}
                    onToggle={() => toggleSection('tafsir')}
                >
                    <TafsirSettingsSection />
                </CollapsibleSettingsSection>

                {/* Prayer time notifications need the native module (modules/prayer-notification) or the desktop app */}
                {isPrayerNotificationSupported() && (
                    <CollapsibleSettingsSection
                        link
                        title={t('prayerNotifications.title')}
                        icon={BellRing}
                        color={iconColor}
                        onToggle={() => navigation.navigate('PrayerNotificationSettings')}
                    />
                )}

                {areWidgetsSupported() && (
                    <CollapsibleSettingsSection
                        title={t('widgets.sectionTitle')}
                        icon={LayoutGrid}
                        color={iconColor}
                        expanded={expandedSections.widgets}
                        onToggle={() => toggleSection('widgets')}
                    >
                        <WidgetSettingsSection />
                        <SettingItem
                            title={t('widgets.mealOnlyTitle')}
                            description={t('widgets.mealOnlyDescription')}
                            value={settings.widgetVerseMealOnly}
                            onValueChange={(value) => updateSettings({ widgetVerseMealOnly: value })}
                            icon={<BookOpenText size={16} color={iconColor} />}
                            iconColor={iconColor}
                            theme={theme}
                        />
                    </CollapsibleSettingsSection>
                )}

                {Platform.OS !== 'web' && (
                    <CollapsibleSettingsSection
                        title={t('appIcon.sectionTitle')}
                        icon={Smartphone}
                        color={iconColor}
                        expanded={expandedSections.appIcon}
                        onToggle={() => toggleSection('appIcon')}
                    >
                        <AppIconSettingsSection />
                    </CollapsibleSettingsSection>
                )}

                <CollapsibleSettingsSection
                    title={t('dataManagement.settingsTitle')}
                    icon={HardDrive}
                    color={iconColor}
                    onToggle={() => navigation.navigate('DataManagement')}
                    link
                />

                <AppUpdateSettingsRow color={iconColor} />
            </ScrollView>
        </SafeAreaView>
    );
};
