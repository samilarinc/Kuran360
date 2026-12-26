import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BookMarked, Check } from 'lucide-react-native';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useEndingPrayer } from '@/hooks/useEndingPrayer';
import { screenLinkProps } from '@/navigation/webLinks';
import { getSurahNameByNumber } from '@/utils/surahName';
import { createStyles } from './index.styles';

const ICON_SIZE = 18;

/** Where the way back to the last-read verse shows */
const RESUME_SCREENS = new Set(['Main', 'Home']);

/** Reading pages and pages with controls in the bottom corner: the prayer reminder would cover them */
const NO_REMINDER_SCREENS = new Set([
    'SurahDetail', 'QuranPage', 'MealReader', 'Tafsir', 'MyVersesPassage', 'RandomVerse', 'RootVerses', 'Memorization', 'VerseFinder',
    'Duas', 'QuranDuas', 'UmrahDuas', 'UmrahGuide', 'Hutbe', 'Siyer', 'Zikirmatik', 'Qibla', 'UmrahProgress', 'EsmaulHusna', 'Mosques',
    'Forum', 'ForumThread', 'DuaRequest',
]);

/**
 * The one floating button: back to the last-read verse, or while a prayer's time is running out,
 * that prayer with "Kıldım", which clears it.
 */
export const FloatingButton: React.FC<{ screen: string }> = ({ screen }) => {
    const { lastRead } = useUserData();
    const { settings } = useSettings();
    const { goToSurahVerse } = useNavigationHelpers();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const { ending, markPrayed } = useEndingPrayer();

    if (ending && !NO_REMINDER_SCREENS.has(screen)) {
        const prayer = t(`prayerNotifications.kazaLabels.${ending.key}`);
        return (
            <View style={styles.surface}>
                <View style={styles.part} accessible accessibilityLabel={t('floatingButton.endingLabel', { prayer, count: ending.minutes })}>
                    <Text style={styles.label}>{prayer}</Text>
                    <Text style={styles.minutes}>{t('floatingButton.minutes', { count: ending.minutes })}</Text>
                </View>
                <View style={styles.rule} />
                <TouchableOpacity
                    style={styles.part}
                    onPress={() => markPrayed(ending.id)}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                >
                    <Check size={ICON_SIZE} color={theme.featuredIcon} />
                    <Text style={styles.label}>{t('prayerNotifications.texts.prayed')}</Text>
                </TouchableOpacity>
            </View>
        );
    }

    const position = lastRead[0];
    if (!position || settings.hideResumeButton || !RESUME_SCREENS.has(screen)) return null;
    const place = `${getSurahNameByNumber(t, position.surahNumber)} ${position.verseNumber}`;

    return (
        <TouchableOpacity
            style={[styles.surface, styles.part]}
            onPress={() => goToSurahVerse(position.surahNumber, position.verseNumber - 1)}
            {...screenLinkProps}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t('resumeReading.accessibilityLabel', { place })}
        >
            <BookMarked size={ICON_SIZE} color={theme.featuredIcon} />
            <Text style={styles.label}>{place}</Text>
        </TouchableOpacity>
    );
};
