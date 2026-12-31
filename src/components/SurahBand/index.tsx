import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArabicText } from '@/components/ArabicText';
import { VerseRose } from '@/components/VerseRose';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { quranData } from '@/data/quranData';
import { FONT_SIZES, LINE_HEIGHTS, RADIUS, SPACING, Theme } from '@/theme';
import { getSurahNameByNumber } from '@/utils/surahName';

const ROSE_SIZE = 34;

/** Where a surah starts on a page: the mushaf's illuminated band, ink green in a gilded frame, with the surah's name */
export const SurahBand: React.FC<{ surahNumber: number }> = ({ surahNumber }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const surah = quranData.surahs[surahNumber - 1];
    const rose = <VerseRose size={ROSE_SIZE} fill={theme.featuredIcon} ring={theme.featured} />;

    return (
        <View style={styles.band} accessible accessibilityRole="header" accessibilityLabel={getSurahNameByNumber(t, surahNumber)}>
            <View style={styles.frame}>
                {rose}
                <View style={styles.names}>
                    <ArabicText style={styles.arabic} singleWord>{surah.arabicName}</ArabicText>
                    <Text style={styles.name} numberOfLines={1}>
                        {`${surahNumber}. ${getSurahNameByNumber(t, surahNumber)}`}
                    </Text>
                    <Text style={styles.count}>{t('surahInfo.verseCount', { count: surah.verseCount })}</Text>
                </View>
                {rose}
            </View>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    band: {
        marginTop: SPACING.lg,
        marginBottom: SPACING.md,
        padding: SPACING.xs,
        borderRadius: RADIUS.sm,
        backgroundColor: theme.featured,
    },
    frame: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: SPACING.sm,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.md,
        borderWidth: 1,
        borderColor: theme.featuredIcon,
        borderRadius: RADIUS.sm / 2,
    },
    names: {
        flex: 1,
        alignItems: 'center',
    },
    arabic: {
        fontSize: FONT_SIZES.xlarge,
        color: theme.featuredIcon,
        textAlign: 'center',
    },
    name: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.featuredText,
    },
    count: {
        fontSize: FONT_SIZES.small,
        lineHeight: LINE_HEIGHTS.small,
        color: theme.featuredMuted,
    },
});
