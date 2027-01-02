import React, { useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BookMarked, Clock } from 'lucide-react-native';
import { PrayerReminderModal } from '@/components/PrayerReminderModal';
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
    'Duas', 'QuranDuas', 'QuranDua', 'UmrahDuas', 'UmrahGuide', 'Hutbe', 'Siyer', 'Zikirmatik', 'Qibla', 'UmrahProgress', 'UmrahMap', 'EsmaulHusna', 'Mosques',
    'Forum', 'ForumThread', 'DuaRequest', 'Sadirvan', 'Hatim',
]);

/**
 * The one floating button: back to the last-read verse, or while a prayer's time is running out,
 * that prayer, which asks whether it is prayed and then goes.
 */
export const FloatingButton: React.FC<{ screen: string }> = ({ screen }) => {
    const { lastRead } = useUserData();
    const { settings } = useSettings();
    const { goToSurahVerse } = useNavigationHelpers();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const { ending, markPrayed } = useEndingPrayer();
    // Of one prayer only, so the next one doesn't open by itself
    const [askedId, setAskedId] = useState<string | null>(null);

    if (ending && !NO_REMINDER_SCREENS.has(screen)) {
        const prayer = t(`prayerNotifications.kazaLabels.${ending.key}`);
        return (
            <>
                <TouchableOpacity
                    style={styles.button}
                    onPress={() => setAskedId(ending.id)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`${prayer}: ${t('floatingButton.timeLeft', { count: ending.minutes })}`}
                >
                    <Clock size={ICON_SIZE} color={theme.featuredIcon} />
                    <Text style={styles.label}>{prayer}</Text>
                    <Text style={styles.minutes}>{t('floatingButton.minutes', { count: ending.minutes })}</Text>
                </TouchableOpacity>
                <PrayerReminderModal
                    prayer={askedId === ending.id ? ending : null}
                    onPrayed={() => markPrayed(ending.id)}
                    onClose={() => setAskedId(null)}
                />
            </>
        );
    }

    const position = lastRead[0];
    if (!position || settings.hideResumeButton || !RESUME_SCREENS.has(screen)) return null;
    const place = `${getSurahNameByNumber(t, position.surahNumber)} ${position.verseNumber}`;

    return (
        <TouchableOpacity
            style={styles.button}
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
