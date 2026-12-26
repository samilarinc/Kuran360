import React, { useEffect, useState } from 'react';
import { Alert, View, Text, TouchableOpacity } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
    BookOpen,
    User,
    Settings,
    Info,
    ChevronRight,
    Plus,
} from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { getSurahNameByNumber } from '@/utils/surahName';
import { isDataUpdateAvailable } from '@/data/quranData';
import { createStyles } from './MainScreen.styles';
import { MenuTileGrid, type MenuTile } from '@/components/MenuTileGrid';
import { ShortcutsSheet } from '@/components/ShortcutsSheet';
import { HAS_SPEECH, MENU_TOOLS } from '@/data/menuTools';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { useShortcutTool } from '@/hooks/useShortcutTools';
import { recordToolUse } from '@/services/menuShortcuts';
import { openHutbe } from '@/services/hutbe';
import { screenLinkProps } from '@/navigation/webLinks';
import { ThreeMonthsCard } from '@/components/ThreeMonthsCard';
import { FastQuestionCard } from '@/components/FastQuestionCard';
import { DailySiyerCard } from '@/components/DailySiyerCard';
import { IhramHomeCard } from '@/components/IhramHomeCard';
import { UpdateReadyBanner } from '@/components/UpdateReadyBanner';

const hasSpeech = HAS_SPEECH;

/** The new data prompt is shown once per app launch, not every time the main screen opens */
let dataUpdatePromptShown = false;

interface MainScreenProps {
    onNavigate: (screen: 'Home' | 'Settings' | 'Search' | 'SearchMenu' | 'About' | 'Profile' | 'RandomVerse' | 'Hatim' | 'UmrahMenu' | 'UmrahProgress' | 'HijriCalendar' | 'Hutbe' | 'ThreeMonths' | 'Kandil' | 'PrayerTimes' | 'QuranPage' | 'MealReader' | 'Sadirvan' | 'MosqueReviews' | 'Siyer' | 'VerseFinder' | 'Memorization' | 'Tafsir' | 'DataManagement' | 'Bookmarks' | 'MyVerses' | 'Talks', params?: any) => void;
}

export const MainScreen: React.FC<MainScreenProps> = ({ onNavigate }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const { lastRead } = useUserData();
    const { goToSurahVerse } = useNavigationHelpers();
    const lastReadPosition = lastRead[0];
    const lastReadLabel = lastReadPosition
        ? `${getSurahNameByNumber(t, lastReadPosition.surahNumber)} ${lastReadPosition.verseNumber}`
        : '';
    const styles = useThemedStyles(createStyles);
    const shortcuts = useMenuShortcuts();
    const shortcutTool = useShortcutTool();
    const [shortcutsSheetOpen, setShortcutsSheetOpen] = useState(false);

    // A newer app version can bring newer data (translations, word meanings): offer to download it
    useEffect(() => {
        if (dataUpdatePromptShown) return;
        void isDataUpdateAvailable().then(available => {
            if (!available || dataUpdatePromptShown) return;
            dataUpdatePromptShown = true;
            const startUpdate = () => onNavigate('DataManagement', { startDataUpdate: true });
            Alert.alert(t('dataUpdatePrompt.title'), t('dataUpdatePrompt.message'), [
                { text: t('dataUpdatePrompt.later'), style: 'cancel' },
                { text: t('dataUpdatePrompt.update'), onPress: startUpdate },
            ]);
        });
    }, [onNavigate, t]);

    /** A tile from the shared tool list (data/menuTools), so menus and shortcuts can't drift apart */
    const tile = (id: string, onPress?: () => void): MenuTile => {
        const tool = MENU_TOOLS[id];
        return {
            id,
            title: t(tool.titleKey),
            Icon: tool.Icon,
            color: tool.tone === 'quran' ? theme.iconPrimary : theme.accent,
            onPress: onPress ?? (() => onNavigate(tool.screen as any, tool.params)),
            notALink: !!onPress,
        };
    };

    const sections: { title: string; items: MenuTile[] }[] = [

        {
            title: t('mainScreen.sections.quran'),
            items: [
                // Speech recognition runs in the browser (WebGPU/WASM) or natively (modules/quran-speech) on Android and iOS
                ...(hasSpeech ? [{ ...tile('verse-finder'), featured: true }] : []),
                // Topic search and verse finding by voice sit in Search; without speech it opens the classic search directly
                tile('search'),
                tile('random-verse'),
                ...(hasSpeech ? [tile('memorization')] : []),
                tile('quran-page'),
                tile('meal-reader'),
                tile('tafsir'),
                tile('hatim'),
                // Verses being memorized or read after each prayer
                tile('my-verses'),
                // Saved verses and their notes
                tile('bookmarks'),
            ],
        },
        {
            // Prayer and its times, and the pilgrimage
            title: t('mainScreen.sections.worship'),
            items: [tile('prayer-times'), tile('qibla'), tile('sadirvan'), tile('mosque-reviews'), tile('kaza'), tile('hijri-calendar'), tile('umrah'), tile('zakat')],
        },
        {
            title: t('mainScreen.sections.duaZikir'),
            items: [tile('duas'), tile('zikirmatik'), tile('esmaul-husna')],
        },
        {
            // Reading and watching to learn
            title: t('mainScreen.sections.learn'),
            items: [tile('siyer'), tile('talks'), tile('hutbe', () => openHutbe(() => onNavigate('Hutbe'), t))],
        },
        {
            title: t('mainScreen.sections.app'),
            items: [
                { id: 'profile', title: t('mainScreen.menu.profile'), Icon: User, color: theme.textSecondary, onPress: () => onNavigate('Profile') },
                { id: 'settings', title: t('mainScreen.menu.settings'), Icon: Settings, color: theme.textSecondary, onPress: () => onNavigate('Settings') },
                { id: 'about', title: t('mainScreen.menu.about'), Icon: Info, color: theme.textSecondary, onPress: () => onNavigate('About') },
            ],
        },
    ];

    const gridSections = sections.slice(0, -1);
    const appSection = sections[sections.length - 1];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>

            <AppHeader
                title={t('mainScreen.appTitle')}
                subtitle={t('mainScreen.appSubtitle')}
                large
            />

            {/* Main Content */}
            <ScrollView
                contentContainerStyle={styles.contentContainer}
                showsVerticalScrollIndicator={false}
            >
                <UpdateReadyBanner />

                {/* Featured action: the surah list, with the last-read place under the title once there is one */}
                <TouchableOpacity
                    style={styles.heroCard}
                    onPress={() => onNavigate('Home')}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    {...screenLinkProps}
                >
                    <View style={styles.heroIconWrap}>
                        <BookOpen size={24} color={theme.featuredIcon} />
                    </View>
                    <View style={common.flex1}>
                        <Text style={styles.heroTitle}>{t('mainScreen.menu.surahs')}</Text>
                        {lastReadPosition && (
                            // Its own touch target inside the card: tapping the place opens that verse, the rest of the card the surah list
                            <TouchableOpacity
                                style={styles.heroResume}
                                onPress={() => goToSurahVerse(lastReadPosition.surahNumber, lastReadPosition.verseNumber - 1)}
                                activeOpacity={0.6}
                                accessibilityRole="button"
                                accessibilityLabel={t('resumeReading.accessibilityLabel', { place: lastReadLabel })}
                                {...screenLinkProps}
                            >
                                <Text style={styles.heroResumeLabel}>{t('mainScreen.resumeLabel')}:</Text>
                                <Text style={styles.heroResumePlace}>{lastReadLabel}</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                    <ChevronRight size={22} color={theme.featuredIcon} strokeWidth={2.5} />
                </TouchableOpacity>

                <IhramHomeCard onPress={() => onNavigate('UmrahProgress')} />

                {/* The three holy months, only in their season */}
                <ThreeMonthsCard onPress={() => onNavigate('ThreeMonths')} onSendCard={kandilId => onNavigate('Kandil', { kandilId })} />

                {/* After iftar on a fasting day: did you fast? */}
                <FastQuestionCard />

                {/* A Seerah event a day, opening the Siyer page at it */}
                <DailySiyerCard onOpen={eventId => onNavigate('Siyer', { eventId })} />

                {/* Shortcuts: pinned tools, or while none is pinned the most opened; any tool, submenus' included */}
                {shortcuts.hidden ? null : shortcuts.shown.length === 0 ? (
                    // Nothing pinned or used often yet: only a way to pin, without a section of its own
                    <TouchableOpacity style={styles.shortcutsAdd} onPress={() => setShortcutsSheetOpen(true)} accessibilityRole="button">
                        <Plus size={16} color={theme.iconPrimary} />
                        <Text style={styles.shortcutsAddText}>{t('shortcuts.add')}</Text>
                    </TouchableOpacity>
                ) : (
                <View style={common.mbLg}>
                    <View style={common.groupHeader}>
                        <Text style={common.groupHeaderLabel}>{shortcuts.auto ? t('shortcuts.autoTitle') : t('shortcuts.title')}</Text>
                        <TouchableOpacity onPress={() => setShortcutsSheetOpen(true)} accessibilityRole="button" hitSlop={8}>
                            <Text style={common.groupHeaderAction}>{t('shortcuts.edit')}</Text>
                        </TouchableOpacity>
                    </View>
                    {(
                        <View style={styles.shortcutsGrid}>
                            {shortcuts.shown.map(id => {
                                const tool = shortcutTool(id);
                                const color = tool.tone === 'quran' ? theme.iconPrimary : theme.accent;
                                return (
                                    <TouchableOpacity
                                        key={id}
                                        style={styles.shortcut}
                                        onPress={() => { void recordToolUse(id); onNavigate(tool.screen as any, tool.params); }}
                                        onLongPress={() => setShortcutsSheetOpen(true)}
                                        activeOpacity={0.7}
                                        accessibilityRole="button"
                                        {...screenLinkProps}
                                    >
                                        <View style={[styles.shortcutIcon, { backgroundColor: color + '1F' }]}>
                                            <tool.Icon size={22} color={color} />
                                        </View>
                                        <Text style={styles.shortcutTitle} numberOfLines={2}>{tool.title}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    )}
                </View>
                )}

                {/* Tool sections as a two-column grid: every tool one tap away without a long list */}
                {gridSections.map((section) => (
                    <View key={section.title} style={common.mbLg}>
                        <Text style={common.groupLabel}>
                            {section.title}
                        </Text>
                        <MenuTileGrid items={section.items} />
                    </View>
                ))}

                {/* Rarely used app pages: a row of small buttons instead of a section of their own */}
                <View style={styles.appLinks}>
                    {appSection.items.map((item) => (
                        <TouchableOpacity
                            key={item.id}
                            style={styles.appLink}
                            onPress={item.onPress}
                            accessibilityRole="button"
                        >
                            <item.Icon size={20} color={theme.textSecondary} />
                            <Text style={styles.appLinkText}>{item.title}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* Footer */}
                <View style={styles.footer}>
                    <Text style={[common.footerText, common.mbXs]}>
                        {t('mainScreen.footerQuote')}
                    </Text>
                    <Text style={[common.smallText, common.textCenter]}>
                        {t('mainScreen.footerReference')}
                    </Text>
                </View>
            </ScrollView>
            <ShortcutsSheet visible={shortcutsSheetOpen} onClose={() => setShortcutsSheetOpen(false)} />
        </SafeAreaView>
    );
};


