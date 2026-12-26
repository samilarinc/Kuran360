import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArabicText } from '@/components/ArabicText';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { UmrahDua } from '@/data/umrahDuas';
import { LINE_HEIGHTS, SPACING, Theme } from '@/theme';

const ARABIC_SIZE = 28;

/** An umrah dua in Arabic, as it is read and what it means */
export const UmrahDuaText: React.FC<{ dua: UmrahDua }> = ({ dua }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.dua}>
            <ArabicText style={styles.arabicText}>{dua.arabic}</ArabicText>
            <Text style={[common.text, styles.reading]}>{dua.transliteration}</Text>
            <Text style={[common.mealText, styles.meaning]}>{t(`umrahDuasScreen.duas.${dua.id}.meaning`)}</Text>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    dua: {
        gap: SPACING.md,
        paddingBottom: SPACING.md,
    },
    // In the user's Arabic font; tall line height so the harakat are not clipped
    arabicText: {
        fontSize: ARABIC_SIZE,
        lineHeight: ARABIC_SIZE * 1.9,
        textAlign: 'right',
        writingDirection: 'rtl',
        color: theme.text,
    },
    reading: {
        lineHeight: LINE_HEIGHTS.medium,
    },
    meaning: {
        paddingTop: SPACING.md,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
});
