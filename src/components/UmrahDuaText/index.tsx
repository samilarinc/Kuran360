import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArabicText } from '@/components/ArabicText';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { UmrahDua } from '@/data/umrahDuas';
import { FONT_SIZES, Theme } from '@/theme';

/** An umrah dua in Arabic, as it is read and what it means */
export const UmrahDuaText: React.FC<{ dua: UmrahDua }> = ({ dua }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    return (
        <>
            <View style={common.mbMd}>
                <Text style={[common.sectionLabel, common.mbXs]}>{t('umrahDuasScreen.arabicLabel')}</Text>
                <ArabicText style={styles.arabicText}>{dua.arabic}</ArabicText>
            </View>
            <View style={common.mbMd}>
                <Text style={[common.sectionLabel, common.mbXs]}>{t('umrahDuasScreen.transliterationLabel')}</Text>
                <Text style={styles.transliterationText}>{dua.transliteration}</Text>
            </View>
            <View style={common.mbMd}>
                <Text style={[common.sectionLabel, common.mbXs]}>{t('umrahDuasScreen.meaningLabel')}</Text>
                <Text style={styles.meaningText}>{t(`umrahDuasScreen.duas.${dua.id}.meaning`)}</Text>
            </View>
        </>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    // In the user's Arabic font; tall line height so the harakat are not clipped
    arabicText: {
        fontSize: FONT_SIZES.xlarge,
        lineHeight: FONT_SIZES.xlarge * 1.9,
        textAlign: 'right',
        writingDirection: 'rtl',
        color: theme.text,
    },
    transliterationText: {
        fontSize: FONT_SIZES.medium,
        fontStyle: 'italic',
        lineHeight: 24,
        color: theme.text,
    },
    meaningText: {
        fontSize: FONT_SIZES.medium,
        lineHeight: 24,
        color: theme.text,
    },
});
