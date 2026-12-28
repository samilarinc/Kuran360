import React, { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EyeOff, Quote } from 'lucide-react-native';
import { HadithColophon } from '@/components/HadithColophon';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToday } from '@/hooks/useToday';
import { linkMenuProps, webSelectable } from '@/navigation/webLinks';
import { DailyHadith, getDailyHadith, hadithLanguage } from '@/services/hadith';
import { FONT_SIZES, SPACING } from '@/theme';

interface DailyHadithCardProps {
    onOpen: (hadithNumber: number) => void;
}

/** The main menu's hadith of the day, with who recorded it and its grade; left out while it can't be loaded */
export const DailyHadithCard: React.FC<DailyHadithCardProps> = ({ onOpen }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const { settings, updateSettings } = useSettings();
    const language = hadithLanguage(i18n.language);
    const today = useToday();
    const hidden = !!settings.hideDailyHadith;
    const [hadith, setHadith] = useState<DailyHadith | null>(null);

    useEffect(() => {
        if (hidden) return;
        let cancelled = false;
        getDailyHadith(language, today)
            .then(daily => { if (!cancelled) setHadith(daily); })
            .catch(() => { if (!cancelled) setHadith(null); });
        return () => { cancelled = true; };
    }, [hidden, language, today]);

    if (hidden || !hadith) return null;

    const askHide = () => Alert.alert(t('hadiths.daily'), t('hadiths.hideMessage'), [
        { text: t('shortcuts.cancel'), style: 'cancel' },
        { text: t('siyer.hide'), onPress: () => updateSettings({ hideDailyHadith: true }) },
    ]);

    return (
        <TouchableOpacity
            style={[common.sectionCardCompact, styles.card]}
            onPress={() => onOpen(hadith.id)}
            onLongPress={Platform.OS === 'web' ? undefined : askHide}
            activeOpacity={0.85}
            accessibilityRole="button"
            {...linkMenuProps('hide:dailyHadith')}
        >
            <View style={styles.head}>
                <Quote size={16} color={theme.accent} />
                <Text style={[common.sectionLabel, common.flex1]}>{t('hadiths.daily')}</Text>
                <TouchableOpacity onPress={askHide} style={styles.hide} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('siyer.hideFromMenu')}>
                    <EyeOff size={16} color={theme.textSecondary} />
                </TouchableOpacity>
            </View>
            <Text style={[common.mealText, styles.text, webSelectable]}>{hadith.title}</Text>
            <HadithColophon attribution={hadith.attribution} grade={hadith.grade} />
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    card: { marginBottom: SPACING.lg, gap: SPACING.xs },
    head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    // A comfortable touch target without making the row taller
    hide: { padding: SPACING.sm, margin: -SPACING.sm },
    text: {
        fontSize: FONT_SIZES.translation + 2,
        lineHeight: (FONT_SIZES.translation + 2) * 1.55,
        marginVertical: SPACING.sm,
    },
});
